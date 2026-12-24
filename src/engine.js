import fs from 'node:fs';
import path from 'node:path';
import { PriorityQueue } from './queue.js';
import { fill, pick, matchGift, loadRules, loadScenario, RULES_PATH, SCENARIO_DIR, ROOT, watchFile } from './config.js';
import { cleanText, isToxic, learnReject, learnOk } from './moderation.js';
import { createGimmicks } from './gimmicks.js';
import { createTipBank, keywords } from './tips.js';
import { createLearner } from './learn.js';
import { createLedger } from './ledger.js';
import { createChatMemory } from './chat-memory.js';
import { createMatchmaker } from './matchmaker.js';

const HISTORY_SIZE = 8;
const orderChars = new Intl.Segmenter('id', { granularity: 'grapheme' });
export function cleanOrder(raw, limit) {
  const text = cleanText(raw);
  if (text.length <= limit) return text;
  const parts = [];
  for (const { segment } of orderChars.segment(text)) {
    if (parts.length === limit) return parts.slice(0, -1).join('').trimEnd() + '…';
    parts.push(segment);
  }
  return text;
}

// Otak simulasi: terima event (komen/gift/like), atur antrian, panggil NPC satu per satu.
export function createEngine({ ai: provider, tts: rawTts, broadcast, hasOverlay, scenarioId }) {
  let live = false, session = 0;
  const ai = { ...provider, enabled: () => live && provider.enabled() };
  function setLive(value) {
    if (live === value) return;
    live = value;
    session++;
    lastActive = Date.now();
    if (live) nextAutoAt = lastActive + between(autoCfg().everyMin) * 60_000;
    nextYap = null;
    if (!live) {
      provider.cancelPending?.();
      for (const item of laterJoin.values()) clearTimeout(item.timer);
      laterJoin.clear();
      if (hostAuto) {
        clearTimeout(autoEndTimer);
        hostAuto = hostLive = paused = false;
      }
      gimmicks.reset();
      greetQueue.length = 0;
      broadcast({ type: 'shush', clearAudio: true });
      skip();
    }
    pushState();
  }
  // Mode "semua komen": kalimat "ketik !rusak" di skenario diganti jadi ajakan komen biasa.
  const anyComment = () => (rules.chat?.mode || 'any') === 'any';
  function adapt(text) {
    if (!text || !anyComment()) return text;
    const cmd = scenario.command.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return String(text)
      .replace(new RegExp(`ketik\\s+${cmd}(\\s*<[^>]*>)?`, 'gi'), 'komen aja')
      .replace(new RegExp(`${cmd}(\\s*<[^>]*>)?`, 'gi'), 'komen');
  }
  const tts = { ...rawTts, say: (text, voice) => rawTts.say(adapt(text), voice) };
  const queue = new PriorityQueue();
  let rules = loadRules();
  let scenario = loadScenario(scenarioId);
  let current = null; // { entry, phase, line, approved }
  let busy = false;
  let paused = false;
  let hostLive = false; // host lagi ngomong langsung: NPC diam & dengerin
  let hostAuto = false; // jeda otomatis: NPC istirahat sebentar (bukan host yang ngomong)
  const history = [];
  const likeCounts = new Map();
  const lastJoin = new Map();
  const speakWaiters = new Map();
  const stats = { joined: 0, served: 0, gifts: 0, likes: 0 };
  let stateTimer = null;

  // Biar live nggak pernah kosong: NPC otomatis, sapaan nama, meteran mood.
  let npcEnabled = rules.npc?.enabled !== false;
  let cameosEnabled = true, lastSummon = 0;
  let lastActive = Date.now(); // terakhir loket sibuk / ada yang ikut
  const greetQueue = []; // { text, who, urgent }
  const greeted = new Map(); // `${kind}:${userId}` -> waktu disapa
  let lastGreet = 0;
  const mood = { value: 0, eventUntil: 0 };
  const tipBank = createTipBank(); // bank saran AI per skenario, data/tips.json
  const learner = createLearner({ log: (m) => log(m) }); // belajar dari reaksi penonton, data/learned.json
  const ledger = createLedger(); // catatan per penonton antar live (khodam, utang), data/ledger.json
  // Skenario game (scene.mode = 'game', misal runner): antrian & NPC mati, event penonton diterusin ke halaman game.
  const isGame = () => scenario.scene?.mode === 'game';
  // foto profil buat halaman game: cuma URL https polos (dipakai di CSS url(), jadi tanpa kutip/kurung/spasi)
  const gameAvatar = (user) => (typeof user?.avatar === 'string' && /^https:\/\/[^\s"'()<>\\]+$/.test(user.avatar) && user.avatar.length < 600 ? user.avatar : null);
  const gameName = (user) => { const n = cleanText(user?.name, 20); return n && !isToxic(n) ? n : 'Seseorang'; };
  const board = loadBoard(); // { spend, like }: userId -> { name, value }, tersimpan di data/leaderboard.json
  let boardTimer = null;
  let cutNpc = false;
  // Tips saat sepi: NPC ngasih tutorial singkat kalau nggak ada yang antri.
  let tipping = false;
  let lastTip = 0;
  let tipGap = 0; // jeda omongan sepi berikutnya (diacak)
  let greetGap = 0; // jeda sapaan berikutnya (diacak)
  const jitter = (sec) => sec * 1000 * (0.75 + Math.random() * 0.75); // 75%..150% biar nggak kayak loop
  let tipBag = [];
  let topicBag = []; // antrian topik cerita AI saat sepi
  let topicKey = '';
  // Saringan spam (rules.chat.spam): batas per orang, komen dobel, banjir copas, link/promo.
  const servedAt = new Map(); // userId -> terakhir dilayani
  const servedCount = new Map(); // userId -> berapa kali dijawab di sesi ini (antrian gilir: yang jarang dijawab duluan)
  // Ingatan obrolan per penonton (per skenario): komen lanjutan dijawab nyambung kayak chat.
  // rules.chat.memory = { turns: 3, minutes: 10 }. turns 0 = mati.
  // Disimpan ke data/chat-memory.json (lihat src/chat-memory.js), jadi tetap ingat walau server di-restart.
  function memoryCfg() {
    return { turns: 3, minutes: 10, ...(rules.chat?.memory || {}) };
  }
  const chatMemory = createChatMemory({ file: path.join(ROOT, 'data', 'chat-memory.json'), cfg: memoryCfg });
  const recall = (s, entry) => chatMemory.recall(s.id, entry.userId ?? entry.id);
  const remember = (s, entry, answer) => chatMemory.remember(s.id, entry.userId ?? entry.id, entry.reason, answer);
  const giftedAt = new Map(); // userId -> terakhir kirim gift
  const ticketLog = new Map(); // userId -> [waktu ambil tiket]
  const chatLog = new Map(); // userId -> [{ t, key }] semua komen (buat deteksi dobel & beruntun)
  const mutedUntil = new Map(); // userId -> waktu bebas
  const recentTexts = new Map(); // teks -> { t, users:Set } buat deteksi copas massal
  const aiStrikes = new Map(); // userId -> jumlah komen yang ditolak AI
  function spamCfg() {
    return {
      enabled: true, cooldownAfterServedSec: 60, maxTickets: 3, windowMin: 10, dupWindowMin: 10,
      copyWindowSec: 30, copyUsers: 3, burstCount: 5, burstSec: 20, muteMin: 5,
      blockLinks: true, giftBypassMin: 30, extraPatterns: [],
      ...(rules.chat?.spam || {}),
    };
  }
  function noteTicket(id) {
    const list = (ticketLog.get(id) || []).filter((t) => Date.now() - t < 3_600_000);
    list.push(Date.now());
    ticketLog.set(id, list);
  }
  function spamCheck(user, raw) {
    const c = spamCfg();
    if (!c.enabled) return null;
    const now = Date.now();
    const id = user.id;
    const key = raw.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '').replace(/(.)\1+/g, '$1');
    // catat semua komen orang ini (juga yang nanti ditolak), buat deteksi beruntun
    const mine = (chatLog.get(id) || []).filter((x) => now - x.t < 3_600_000);
    mine.push({ t: now, key });
    chatLog.set(id, mine.slice(-30));
    if (chatLog.size > 3000) chatLog.delete(chatLog.keys().next().value);

    if ((mutedUntil.get(id) || 0) > now) return 'lagi di-mute (spam beruntun)';
    if (mine.filter((x) => now - x.t < c.burstSec * 1000).length > c.burstCount) {
      mutedUntil.set(id, now + c.muteMin * 60_000);
      return `komen beruntun, di-mute ${c.muteMin} menit`;
    }
    if (c.blockLinks && SPAM_RE.test(raw)) return 'link/promo';
    for (const pat of c.extraPatterns || []) {
      try { if (new RegExp(pat, 'i').test(raw)) return 'pola spam'; } catch { /* pola salah: abaikan */ }
    }
    const letters = raw.toLowerCase().replace(/[^a-z]/g, '');
    if (letters.length >= 6 && new Set(letters).size <= 2) return 'huruf diulang-ulang';
    // teks sama persis dari banyak orang dalam waktu singkat = copas massal
    if (key.length >= 4) {
      for (const [k, v] of recentTexts) if (now - v.t > c.copyWindowSec * 1000) recentTexts.delete(k);
      const r = recentTexts.get(key) || { t: now, users: new Set() };
      r.users.add(id);
      recentTexts.set(key, r);
      if (r.users.size >= c.copyUsers) return 'copas massal';
    }

    const vip = now - (giftedAt.get(id) || 0) < c.giftBypassMin * 60_000;
    if (vip) return null;
    // komen yang sama dari orang yang sama (sudah pernah jadi tiket / dikirim sebelumnya)
    if (key && mine.slice(0, -1).some((x) => x.key === key && now - x.t < c.dupWindowMin * 60_000)) return 'komen dobel';
    // batas per orang (0 = mati): komen beda dari orang yang sama tetap dilayani
    if (c.cooldownAfterServedSec > 0 && now - (servedAt.get(id) || 0) < c.cooldownAfterServedSec * 1000) return 'baru aja dilayani, kasih giliran yang lain';
    const tickets = (ticketLog.get(id) || []).filter((t) => now - t < c.windowMin * 60_000);
    if (c.maxTickets > 0 && tickets.length >= c.maxTickets) return `sudah ${tickets.length} tiket dalam ${c.windowMin} menit`;
    return null;
  }
  let tipCut = false; // penonton datang pas AI masih mikir: omongannya dibatalkan
  const yapHistory = []; // omongan terakhir, biar AI nggak ngulang // penonton asli datang pas NPC lagi dilayani: NPC diusir

  // Polling, satu kata, kirim semangat, absen hadir (cuma skenario yang punya scene.gimmicks).
  const gimmicks = createGimmicks({
    getScenario: () => scenario,
    broadcast,
    toast,
    log,
    check: safeToRead,
    isToxic,
    isSmallTalk: (w) => smallTalk(w) !== null,
    isCrisis,
    firstName,
  });

  // Teks penonton yang mau dibacakan / ditampilkan: saringan lokal dulu, lalu AI kalau nyala.
  async function safeToRead(text) {
    if (!text || isToxic(text) || SPAM_RE.test(text)) return false;
    const mod = aiFilterCfg();
    if (!mod.enabled || !ai.enabled() || !ai.moderate) return true;
    const res = await ai.moderate(text, { ...mod, context: scenario.scene?.modContext || scenario.title }).catch(() => null);
    return res ? res.ok : mod.failOpen;
  }

  watchFile(RULES_PATH, () => {
    try {
      rules = loadRules();
      npcEnabled = rules.npc?.enabled !== false;
      log('aturan gift di-reload');
      pushState();
    } catch (err) {
      log(`rules.json error, aturan lama tetap dipakai: ${err.message}`);
    }
  });
  watchFile(SCENARIO_DIR, () => {
    try {
      scenario = loadScenario(scenario.id);
      log(`skenario ${scenario.id} di-reload`);
      pushState();
    } catch (err) {
      log(`skenario error, versi lama tetap dipakai: ${err.message}`);
    }
  });

  function log(msg) {
    console.log(`[engine] ${msg}`);
  }

  // ---------- event dari TikTok / simulator ----------

  function onChat({ user, text }) {
    noteUser(user);
    learner.note('chat');
    if (isGame()) {
      if (/\bh+i+h+u+|\blompat\b|\bjump\b/i.test(String(text || ''))) broadcast({ type: 'game', kind: 'hihu', name: gameName(user) });
      // komen pendek (pilih tim, dukungan) diteruskan apa adanya ke halaman game
      const short = cleanText(String(text || '').normalize('NFKC'), 100);
      if (short && !isToxic(short)) broadcast({ type: 'game', kind: 'chat', moderator: user?.moderator === true, uid: String(user?.id ?? ''), name: gameName(user), avatar: gameAvatar(user), text: short });
      return;
    }
    const cmd = scenario.command.toLowerCase();
    // huruf hias (𝚖𝚊𝚔𝚊𝚜𝚒𝚑, ｍａｋａｓｉｈ) -> huruf biasa, biar AI, layar, dan TTS baca dengan benar
    const raw = String(text || '').normalize('NFKC').replace(/\s+/g, ' ').trim();
    const viaCmd = raw.toLowerCase().startsWith(cmd);
    const triggers = scenario.scene?.cameoCommands;
    const keyword = raw.toLowerCase();
    if (triggers && Object.hasOwn(triggers, keyword)) {
      if (cameosEnabled && !paused && (mutedUntil.get(user.id) || 0) <= Date.now() && Date.now() - lastSummon >= 10000) {
        lastSummon = Date.now();
        broadcast({ type: 'cameo', id: triggers[keyword] });
      }
      return;
    }
    // Vote polling ("1"/"2"), satu kata, kirim semangat, absen hadir: dipakai gimmick, bukan tiket.
    if (!viaCmd && (mutedUntil.get(user.id) || 0) <= Date.now() && gimmicks.onChat(user, raw)) {
      skipGreet(user.id);
      lastActive = Date.now();
      return;
    }
    // mode "any": komen apa pun = ambil tiket; mode "command": wajib diawali perintah
    if (!viaCmd && (!anyComment() || raw.length < (rules.chat?.minChars ?? 2))) return;
    // Orang yang udah komen nggak perlu disapa "Hi" lagi: langsung urus komennya.
    skipGreet(user.id);
    // komen yang cuma salam/sapaan ("assalamualaikum", "halo kak", "p") dibalas sapaan, bukan jadi tiket
    if (!viaCmd) {
      // balasan ke penonton lain yang isinya cuma mention + emoji ("@penonton 🤣🤣") bukan pertanyaan buat NPC
      if (/@\S/.test(raw) && !/\p{L}{2,}/u.test(raw.replace(/@\S+/g, ''))) return;
      // komen yang isinya cuma nama dia sendiri ("@budi santai😮‍💨") bukan pesanan
      const bare = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
      if (bare(raw) && bare(user.name) && (bare(raw) === bare(user.name) || bare(user.name).includes(bare(raw)))) return;
      const kind = smallTalk(raw);
      if (kind === 'noise') return; // reaksi/emoji doang, bukan masalah
      if (kind) {
        lastActive = Date.now();
        shooNpc();
        return greet(kind, user);
      }
    }

    if (isToxic(raw)) return log(`🚫 ${user.name}: komen kasar disaring`);
    const spam = spamCheck(user, raw);
    if (spam) {
      if (spam === 'komen dobel') dupNotice(user);
      return log(`🚫 ${user.name}: ${spam} ("${raw.slice(0, 40)}")`);
    }

    // Lolos saringan lokal -> langsung ambil nomor (nggak nunggu AI).
    // AI tetap ngecek di belakang: kalau melanggar, dicoret dari antrian; kalau keburu dipanggil,
    // komennya baru dibacakan setelah hasil cek keluar (lihat serve). Pesan krisis nggak dikirim ke AI.
    enqueue(user, raw, viaCmd);
  }

  // Ambil nomor + cek moderasi AI di belakang. Dipanggil dari onChat, atau dari komen yang ditunda (lihat admit).
  function enqueue(user, raw, viaCmd, retry = false) {
    const entry = admit(user, raw, viaCmd, retry);
    const mod = aiFilterCfg();
    if (!entry || entry.crisis) return;
    if (!mod.enabled || !ai.enabled() || !ai.moderate) return announce(entry);
    // konteks skenario: tanpa ini "beli kopi" di live warung dikira jualan/spam
    const context = scenario.scene?.modContext || `${scenario.title}. Penonton diajak komen sesuai tema ini.`;
    // tiket bisa diperbarui komen yang lebih baru: hasil cek komen lama nggak boleh nyoret tiket
    const ver = (entry.modVer || 0) + 1;
    entry.modVer = ver;
    entry.modCheck = ai.moderate(raw, { ...mod, context }).catch(() => null).then((res) => {
      if (entry.modVer !== ver) return true;
      if (res?.ok && mod.learn) learnOk(raw);
      if (!res) {
        if (mod.failOpen) return true;
        rejectEntry(entry, 'AI nggak bisa ngecek, komen dilewati');
        return false;
      }
      if (res.ok) return true;
      // label yang dibolehkan (rules.chat.aiFilter.allowLabels, mis. "spam"): tetap dibacakan, nggak dipelajari
      if ((mod.allowLabels || []).includes(res.label)) {
        log(`ℹ️ ${entry.ticket} ${entry.name}: AI bilang ${res.label}, tapi label ini dibolehkan`);
        return true;
      }
      if (mod.learn) {
        const fresh = learnReject(raw, res.words, user.id, res.label, mod);
        if (fresh.length) log(`🧠 kata baru dipelajari: ${fresh.join(', ')} (berikutnya disaring tanpa AI)`);
      }
      // tiap komen dinilai sendiri; mute cuma buat pelanggar berulang dalam strikeWindowMin menit, dan sebentar aja
      const prev = aiStrikes.get(user.id);
      const fresh = prev && Date.now() - prev.t < (mod.strikeWindowMin ?? 10) * 60_000;
      const strikes = (fresh ? prev.n : 0) + 1;
      aiStrikes.set(user.id, { n: strikes, t: Date.now() });
      const mute = mod.strikesToMute > 0 && strikes >= mod.strikesToMute;
      if (mute) {
        mutedUntil.set(user.id, Date.now() + (mod.muteMin ?? 2) * 60_000);
        aiStrikes.delete(user.id);
      }
      rejectEntry(entry, `AI bilang ${res.label}${mute ? ', di-mute' : ''} ("${raw.slice(0, 40)}")`);
      return false;
    });
    // Komen baru tampil di layar setelah lolos cek. Hasil cek versi lama diabaikan.
    entry.modCheck.then((ok) => { if (ok && entry.modVer === ver) announce(entry); });
  }

  // Pop-up komentar di overlay: isi komen + antrean ke berapa dari total. position 0 = sedang dilayani.
  function announce(entry) {
    const serving = current?.entry === entry;
    if (entry.crisis || (!serving && queue.get(entry.userId) !== entry)) return;
    broadcast({
      type: 'comment', ticket: entry.ticket, name: entry.name, avatar: entry.avatar, vip: Boolean(entry.vip),
      text: entry.reason, position: serving ? 0 : queue.position(entry.userId), total: queue.size,
    });
  }

  // Komen yang sudah dapat nomor ternyata melanggar: coret dari antrian (yang lagi dipanggil dibatalkan di serve).
  function rejectEntry(entry, why) {
    log(`🚫 ${entry.ticket} ${entry.name}: ${why}`);
    // yang lagi dipanggil ditangani di serve (biar nggak dobel ngomong)
    if (current?.entry !== entry) queueViolation();
    if (queue.get(entry.userId) === entry) {
      queue.remove(entry.userId);
      pushState();
    }
  }

  // Komen melanggar: NPC nggak bacain komennya, cukup celetukan halus (tanpa nyebut nama biar nggak malu-maluin).
  // Per skenario bisa diganti lewat scene.violationLines. Dibatasi sekali per 20 detik biar nggak cerewet.
  const DEFAULT_VIOLATION = [
    'Waduh, kalau yang itu perkara sulit. Kita ganti topik yang lain aja ya.',
    'Aduh, yang itu nggak bisa aku bahas di sini, maaf ya. Coba cerita yang lain, aku dengerin kok.',
    'Hmm, pertanyaan yang itu kita lewatin dulu ya. Yang lain masih banyak yang nunggu.',
    'Waduh waduh, itu di luar kemampuanku. Komen yang lain aja ya, aku tungguin.',
    'Eh, yang itu jangan di sini ya. Santai aja, cerita yang lain pasti aku jawab.',
  ];
  let lastViolation = 0;
  function violationLine(force = false) {
    if (!force && Date.now() - lastViolation < 20_000) return '';
    lastViolation = Date.now();
    return pick(scenario.scene?.violationLines?.length ? scenario.scene.violationLines : DEFAULT_VIOLATION);
  }
  // Komen dobel: kasih tahu orangnya (sekali per 5 menit per orang, maks sekali per 15 detik), biar nggak ngirim ulang terus.
  // scene.dupNotice = false buat matiin, scene.dupLines.waiting / .served buat ganti kalimatnya ({name}).
  const DUP_LINES = {
    waiting: ['Kak {name}, komenmu udah masuk kok, nggak usah dikirim ulang ya. Sabar, tunggu giliran.', 'Kak {name}, udah dicatat ya, komen yang sama nggak perlu diulang. Bentar lagi giliranmu.'],
    served: ['Kak {name}, komen yang itu udah dijawab tadi ya. Kalau mau, tanya yang lain aja.', 'Kak {name}, yang itu udah dibahas barusan. Komen hal lain, nanti dijawab lagi.'],
  };
  const dupTold = new Map(); // userId -> waktu terakhir dikasih tahu
  let lastDupNotice = 0;
  function dupNotice(user) {
    if (scenario.scene?.dupNotice === false) return;
    const now = Date.now();
    if (now - (dupTold.get(user.id) || 0) < 5 * 60_000 || now - lastDupNotice < 15_000) return;
    if (greetQueue.some((g) => g.event === 'dup')) return;
    dupTold.set(user.id, now);
    if (dupTold.size > 1000) dupTold.delete(dupTold.keys().next().value);
    lastDupNotice = now;
    const kind = queue.has(user.id) ? 'waiting' : 'served';
    const lines = scenario.scene?.dupLines?.[kind]?.length ? scenario.scene.dupLines[kind] : DUP_LINES[kind];
    greetQueue.push({ text: fill(pick(lines), { name: firstName(user.name || '') || 'kak' }), fromChat: true, event: 'dup', at: now });
    log(`🔁 ${user.name}: dikasih tahu komennya dobel`);
  }
  function queueViolation() {
    const text = violationLine();
    if (text && !greetQueue.some((g) => g.violation)) greetQueue.push({ text, fromChat: true, violation: true, event: 'violation', at: Date.now() });
  }

  function aiFilterCfg() {
    return { enabled: true, perMinute: 30, timeoutMs: 3000, failOpen: true, strikesToMute: 2, learn: true, promoteAfterUsers: 2, maxOkSeen: 0, ...(rules.chat?.aiFilter || {}) };
  }

  // Komen yang sudah lolos semua saringan: ambil tiket.
  const laterJoin = new Map(); // userId -> { raw, viaCmd, timer }: komen yang nunggu jeda antri
  const lastAsked = new Map(); // userId -> isi tiket terakhir (buat buang komen yang diketik ulang)
  function admit(user, raw, viaCmd, retry = false) {
    const cmd = scenario.command.toLowerCase();
    const limits = rules.limits || {};
    const orderLimit = scenario.scene?.orderMaxChars;
    const reasonText = (text, combined = false) => orderLimit
      ? cleanOrder(text, orderLimit)
      : cleanText(text, (limits.reasonMaxChars || 80) * (combined ? 2 : 1));
    if (queue.has(user.id)) {
      if (viaCmd) return toast('info', `${user.name}, antreanmu ke-${queue.position(user.id)} dari ${queue.size}`);
      // Mode semua komen: orang yang lagi antri nulis komen baru (biasanya pertanyaan aslinya, habis "hai").
      // Isi tiketnya diganti komen terbaru biar yang dijawab nyambung. Komen pendek ("mbah", "hihu") nggak ngeganti.
      const entry = queue.get(user.id);
      const fresh = reasonText(raw);
      if (!fresh || fresh.length < 6 || entry.crisis) return;
      // komen baru lebih pendek dari pertanyaan yang sudah ada ("TERAWANG" habis "aku lulus PTN ga"): digabung, bukan dibuang
      const keepOld = entry.reason.length >= 10 && fresh.length < entry.reason.length && !entry.reason.includes(fresh);
      entry.reason = keepOld ? reasonText(`${entry.reason}. ${fresh}`, true) : fresh;
      if (user.avatar) entry.avatar = user.avatar;
      if (isCrisis(raw)) {
        entry.crisis = true;
        entry.reason = 'cerita pribadi';
        queue.boost(user.id, { priority: 1000 });
      }
      log(`✏️ ${entry.ticket} ${entry.name}: tiket diperbarui "${entry.crisis ? 'cerita pribadi' : entry.reason}"`);
      pushState();
      return entry; // dicek moderasi ulang pakai komen yang baru
    }
    if (queue.size >= (limits.maxQueue || 60)) return toast('warn', 'Antrian penuh, coba lagi nanti');
    const cooldown = (limits.joinCooldownSec || 10) * 1000;
    const wait = cooldown - (Date.now() - (lastJoin.get(user.id) || 0));
    const serving = current?.entry?.userId === user.id || current?.entry?.id === user.id;
    if (wait > 0 || serving) {
      // balasan singkat ke jawaban barusan ("oke mang", "makasih", "wkwk") nggak perlu jadi tiket baru
      if (/^(ok(e|ey|ay)?|siap|sip|makasih|mksh|terima ?kasih|thanks?|mantap|wk(wk)*|ha(ha)+|iya|y+a+|baik)\b/i.test(raw.trim()) && raw.trim().split(/\s+/).length <= 3) return;
      // isinya sama dengan yang barusan dijawab (diketik ulang): nggak usah dilayani dua kali
      const lastReason = serving ? current.entry.reason : lastAsked.get(user.id);
      if (lastReason) {
        const a = keywords(raw), b = new Set(keywords(lastReason));
        if (a.length && a.filter((w) => b.has(w)).length / a.length >= 0.6) return;
      }
      // Baru dilayani / baru antri: komennya jangan dibuang, simpan lalu masukin antrian begitu jedanya lewat.
      const held = laterJoin.get(user.id);
      if (held) { held.raw = raw; held.viaCmd = viaCmd; return; }
      const item = { raw, viaCmd };
      item.timer = setTimeout(() => { laterJoin.delete(user.id); enqueue(user, item.raw, item.viaCmd, true); }, Math.max(wait, 0) + (serving ? 3000 : 300));
      laterJoin.set(user.id, item);
      if (!retry) log(`⏳ ${user.name}: komen "${raw.slice(0, 40)}" disimpan, masuk antrian sebentar lagi`);
      return;
    }
    lastJoin.set(user.id, Date.now());
    noteTicket(user.id);

    const reason = reasonText(viaCmd ? raw.slice(cmd.length) : raw) || 'tanpa alasan';
    const entry = queue.add({ ...user, name: cleanText(user.name, 24) || 'Anonim' }, reason, scenario.ticketPrefix);
    entry.fromLive = live;
    lastAsked.set(user.id, reason);
    if (lastAsked.size > 3000) lastAsked.delete(lastAsked.keys().next().value);
    // antrian gilir (rules.limits.fairQueue, default nyala): yang belum/jarang dijawab didahulukan
    entry.servedBefore = limits.fairQueue === false ? 0 : servedCount.get(user.id) || 0;
    if (isCrisis(raw)) {
      // Topik bunuh diri / menyakiti diri: jangan dibacakan, jangan ke AI, langsung didahulukan.
      entry.crisis = true;
      entry.reason = 'cerita pribadi';
      queue.boost(user.id, { priority: 1000 });
      log(`⚠️ ${entry.ticket} ${entry.name}: pesan sensitif, dijawab dengan kalimat aman`);
    }
    stats.joined++;
    lastActive = Date.now();
    shooNpc();
    log(`🎫 ${entry.ticket} ${entry.name}: "${reason}" (antrian ${queue.size})`);
    pushState();
    tick();
    return entry;
  }

  function onGift({ user, name, diamonds, count }) {
    learner.note('diamond', Math.max(1, diamonds || 1) * Math.max(1, count || 1));
    if (isGame()) {
      const n = Math.max(1, count || 1);
      stats.gifts += n;
      bump(board.spend, user, Math.max(1, diamonds || 1) * n);
      broadcast({ type: 'game', kind: 'gift', uid: String(user?.id ?? ''), name: gameName(user), avatar: gameAvatar(user), gift: cleanText(name, 24) || 'gift', coins: Math.max(1, diamonds || 1), count: n });
      return pushState();
    }
    const rule = matchGift(rules, { name, diamonds });
    giftedAt.set(user.id, Date.now()); // penyawer bebas dari batas antri
    giftAction(user, name, Math.max(1, diamonds || 1) * Math.max(1, count || 1));
    giftPopup(user, name, Math.max(1, count || 1));
    if (!rule) return;
    const n = Math.max(1, count || 1);
    stats.gifts += n;
    addMood('giftDiamond', Math.max(1, diamonds || 1) * n);
    bump(board.spend, user, Math.max(1, diamonds || 1) * n);
    const inQueue = queue.boost(user.id, {
      priority: rule.priority * n,
      approvalBonus: (rule.approvalBonus || 0) * n,
      vip: Boolean(rule.vip),
      gifted: true,
    });
    const where = inQueue
      ? `naik ke posisi ${queue.position(user.id)}`
      : `prioritas disimpan, ketik ${scenario.command} buat antri`;
    toast(rule.effect || 'small', `${user.name} kirim ${name}${n > 1 ? ` x${n}` : ''} (${rule.label || 'gift'}): ${where}`, {
      avatar: user.avatar,
    });
    pushState();
  }

  // Gift -> NPC beraksi (joget / pesta / love / angguk) + kalimat terima kasih. Aturan di rules.giftActions.
  // foto avatar gede di layar tiap ada yang gift (rules.giftPopup). Combo beruntun dari orang yang sama cukup sekali per cooldownSec.
  const popAt = new Map();
  function giftPopup(user, giftName, count) {
    const cfg = { enabled: true, cooldownSec: 8, ...(rules.giftPopup || {}) };
    if (!cfg.enabled || !user?.id) return;
    if (Date.now() - (popAt.get(user.id) || 0) < cfg.cooldownSec * 1000) return;
    popAt.set(user.id, Date.now());
    if (popAt.size > 500) popAt.delete(popAt.keys().next().value);
    const full = cleanText(user.name, 24);
    const name = full && !isToxic(full) ? full : 'Kakak';
    broadcast({ type: 'giftpop', name, avatar: user.avatar || null, gift: cleanText(giftName, 24) || 'gift', count, npc: scenario.npc?.name || '' });
  }

  // scene.giftActions (opsional) di skenario menimpa rules.giftActions (mis. dukun & warung: gift berapa pun = joget)
  function giftActCfg() {
    return { enabled: true, cooldownSec: 60, list: [], ...(rules.giftActions || {}), ...(scenario.scene?.giftActions || {}) };
  }

  function giftAction(user, giftName, total) {
    const cfg = giftActCfg();
    if (!cfg.enabled || !cfg.list.length) return;
    const hit = matchGift({ gifts: cfg.list }, { name: giftName, diamonds: total });
    if (!hit?.action) return;
    const key = `gift:${user.id}`;
    if (Date.now() - (greeted.get(key) || 0) < cfg.cooldownSec * 1000) return; // combo beruntun: cukup sekali
    greeted.set(key, Date.now());
    const full = cleanText(user?.name, 24);
    const name = full && full !== 'Kakak' && !isToxic(full) ? firstName(full) : 'Kakak';
    broadcast({ type: 'action', action: hit.action, sec: hit.sec || 4, name });
    const lines = hit.say ? scenario.scene?.giftLines?.[hit.say] || DEFAULT_GIFT_LINES[hit.say] : null;
    if (!lines?.length) return;
    for (let i = greetQueue.length - 1, n = 0; i >= 0; i--) if (greetQueue[i].gift && ++n >= 3) greetQueue.splice(i, 1); // maksimal 3 nunggu
    greetQueue.push({ text: fill(pick(lines), { name, gift: giftName }), who: { name, kind: 'gift', userId: user.id, avatar: user.avatar || null }, gift: true, at: Date.now() });
    tick();
  }

  function onLike({ user, count }) {
    noteUser(user);
    learner.note('like', count);
    if (isGame()) {
      stats.likes += count;
      bump(board.like, user, count);
      broadcast({ type: 'game', kind: 'like', uid: String(user?.id ?? ''), name: gameName(user), avatar: gameAvatar(user), count });
      return pushState();
    }
    stats.likes += count;
    addMood('like', count);
    bump(board.like, user, count);
    const cfg = rules.likes;
    if (!cfg?.every) return pushState();
    const before = likeCounts.get(user.id) || 0;
    const after = before + count;
    likeCounts.set(user.id, after);
    const earned = Math.floor(after / cfg.every) - Math.floor(before / cfg.every);
    if (earned > 0) {
      queue.boost(user.id, { priority: earned * cfg.priority });
      toast('like', `${user.name} tembus ${Math.floor(after / cfg.every) * cfg.every} like, +${earned * cfg.priority} prioritas`);
    }
    pushState();
  }

  function onSocial(kind, { user }) {
    learner.note(kind);
    if (isGame()) return broadcast({ type: 'game', kind, name: gameName(user) });
    addMood(kind, 1);
    greet(kind, user);
    const cfg = rules[kind];
    if (!cfg?.priority) return pushState();
    queue.boost(user.id, { priority: cfg.priority });
    toast(kind, `${user.name} ${kind === 'follow' ? 'follow' : 'share live'}, +${cfg.priority} prioritas`);
    pushState();
  }

  function onJoin({ user }) {
    learner.note('join');
    // halaman game: yang join ikut jadi pengejar (runner)
    if (isGame()) return broadcast({ type: 'game', kind: 'join', uid: String(user?.id ?? ''), name: gameName(user), avatar: gameAvatar(user) });
    greet('join', user);
  }

  // ---------- papan top spender / top like ----------

  function bump(map, user, amount) {
    const name = cleanText(user?.name, 24);
    if (!user?.id || !name || isToxic(name)) return;
    const row = map.get(user.id) || { name, value: 0 };
    row.name = name;
    row.value += amount;
    map.set(user.id, row);
    saveBoard();
  }
  // Disimpan ke file (ditunda 3 detik biar banjir like nggak nulis terus), jadi tetap ada setelah restart.
  function saveBoard() {
    if (boardTimer) return;
    boardTimer = setTimeout(() => {
      boardTimer = null;
      // penonton palsu dari simulator (id "sim-...") nggak ikut disimpan, biar papan live tetap asli
      const keep = (map) => Object.fromEntries([...map.entries()].filter(([id]) => !isSimId(id)).sort((a, b) => b[1].value - a[1].value).slice(0, 500));
      const data = JSON.stringify({ room: board.room || null, spend: keep(board.spend), like: keep(board.like) });
      fs.mkdir(path.dirname(BOARD_PATH), { recursive: true }, () => {
        fs.writeFile(BOARD_PATH, data, (err) => err && log(`gagal simpan papan top: ${err.message}`));
      });
    }, 3000);
  }
  function boardCfg() {
    return { enabled: true, size: 3, minDiamonds: 1, minLikes: 50, ...(rules.leaderboard || {}) };
  }
  function topOf(map, min, size) {
    return [...map.values()].filter((r) => r.value >= min).sort((a, b) => b.value - a.value).slice(0, size);
  }
  // Live baru (room TikTok beda dari yang tersimpan): Top Penyemangat (like) mulai dari nol,
  // Top Donatur (spend) TETAP dibawa antar live. Mau ikut di-reset tiap live: rules.leaderboard.resetSpendOnNewLive = true.
  // Restart engine di tengah live yang sama tetap lanjut. Hapus manual cuma lewat tombol "Reset papan" di admin.
  function onLiveRoom(roomId) {
    const room = String(roomId || '');
    if (!room || board.room === room) return;
    const fresh = Boolean(board.room) || board.like.size || board.spend.size;
    board.room = room;
    if (fresh && boardCfg().resetSpendOnNewLive === true) return resetBoard('live baru');
    if (fresh && board.like.size) {
      board.like.clear();
      log('Top Penyemangat di-reset (live baru), Top Donatur tetap');
      pushState();
    }
    saveBoard();
  }
  function resetBoard(why = '') {
    board.spend.clear();
    board.like.clear();
    saveBoard();
    log(`papan top di-reset${why ? ` (${why})` : ''}`);
    pushState();
  }

  // ---------- sapaan pakai nama ----------

  function greetCfg() {
    return { join: true, follow: true, share: true, salam: true, hello: true, joinText: 'Hi {name}', staleSec: 20, perUserCooldownMin: 30, maxPending: 3, ...(rules.greet || {}), ...(scenario.scene?.greetRules || {}) };
  }

  function greet(kind, user) {
    const cfg = greetCfg();
    const full = cleanText(user?.name, 24);
    if (!full || full === 'Kakak' || isToxic(full)) return; // nama isinya emoji doang: nggak usah disapa
    const name = firstName(full);
    noteViewer(name);
    if (kind === 'join') { joinsSinceRecap++; freshNames.delete(name); freshNames.add(name); if (freshNames.size > 12) freshNames.delete(freshNames.values().next().value); }
    if (!cfg[kind]) return;
    const key = `${kind}:${user.id}`;
    if (Date.now() - (greeted.get(key) || 0) < cfg.perUserCooldownMin * 60_000) return;
    // Sapaan "masuk" cuma pas sepi: ada antrian / dia udah antri = dilewati.
    if (kind === 'join' && (queue.size > 0 || queue.has(user.id) || greetQueue.filter((g) => !g.fromChat).length >= cfg.maxPending)) return;
    // Masuk = sapaan singkat: scene.greet.joinText skenario (kalau ada), kalau nggak rules.greet.joinText ("Hi {nama}").
    // Yang lain tetap pakai kalimat skenario.
    const joinText = scenario.scene?.greet?.joinText || cfg.joinText;
    const lines = kind === 'join' && joinText ? [joinText] : scenario.scene?.greet?.[kind] || DEFAULT_GREET[kind];
    if (!lines?.length) return;
    greeted.set(key, Date.now());
    if (greeted.size > 2000) greeted.clear();
    if (greetQueue.length >= cfg.maxPending + 2) greetQueue.pop();
    greetQueue.push({ text: fill(pick(lines), { name }), who: { name, kind, userId: user.id, avatar: user.avatar || null }, fromChat: kind === 'salam' || kind === 'hello', at: Date.now() });
  }

  // Penonton yang baru lewat (masuk/follow/share/komen): dipakai omongan sepi yang menyapa {name}.
  const recentViewers = [];
  const recentReplies = []; // jawaban AI terakhir (ke siapa pun), biar gaya nggak monoton
  function noteUser(user) {
    const full = cleanText(user?.name, 24);
    if (full && full !== 'Kakak' && !isToxic(full)) noteViewer(firstName(full));
  }
  function noteViewer(name) {
    if (!name) return;
    const i = recentViewers.indexOf(name);
    if (i >= 0) recentViewers.splice(i, 1);
    recentViewers.push(name);
    if (recentViewers.length > 20) recentViewers.shift();
  }

  // Penonton ini baru komen: buang sapaan masuk/follow/share dia yang belum kebaca,
  // dan tandai sudah disapa supaya nggak di-"Hi" belakangan.
  function skipGreet(userId) {
    for (let i = greetQueue.length - 1; i >= 0; i--) {
      const g = greetQueue[i];
      if (!g.urgent && !g.fromChat && !g.gift && g.who?.userId === userId) greetQueue.splice(i, 1); // makasih gift tetap dibacakan
    }
    greeted.set(`join:${userId}`, Date.now());
  }

  // ---------- meteran mood HRD ----------

  function moodCfg() {
    return { goal: 500, eventSec: 90, maxApprovalBonus: 0.2, ...(rules.mood || {}), points: { like: 1, giftDiamond: 5, follow: 20, share: 30, ...(rules.mood?.points || {}) } };
  }
  function eventActive() {
    return mood.eventUntil > Date.now();
  }
  function addMood(source, amount) {
    const cfg = moodCfg();
    if (!cfg.goal || eventActive()) return;
    mood.value += (cfg.points[source] || 0) * amount;
    if (mood.value >= cfg.goal) startEvent();
  }
  function startEvent() {
    const cfg = moodCfg();
    mood.value = cfg.goal;
    mood.eventUntil = Date.now() + cfg.eventSec * 1000;
    const lines = scenario.scene?.event?.start || DEFAULT_EVENT.start;
    greetQueue.unshift({ text: fill(pick(lines), { sec: cfg.eventSec }), urgent: true, event: 'start' });
    shooNpc();
    toast('vip', `🎉 ${scenario.scene?.event?.title || DEFAULT_EVENT.title}! Semua pengajuan di-ACC ${cfg.eventSec} detik`);
    log('event mood dimulai');
    pushState();
  }
  function checkEventEnd() {
    if (!mood.eventUntil || eventActive()) return;
    mood.eventUntil = 0;
    mood.value = 0;
    const lines = scenario.scene?.event?.end || DEFAULT_EVENT.end;
    greetQueue.unshift({ text: pick(lines), urgent: true, event: 'end' });
    log('event mood selesai');
    pushState();
  }

  // ---------- loop pelayanan ----------
  // Dicek tiap detik: sapaan dulu, lalu antrian asli, kalau sepi kelamaan NPC yang maju.

  setInterval(() => tick(), 1000);

  async function tick() {
    if (isGame()) return; // game jalan sendiri di halaman runner
    if (live || !session) checkEventEnd();
    if (live) maybePrepareYap(Date.now());
    if (busy || paused) return;
    const now = Date.now();
    const gap = greetGap || (greetCfg().minGapSec ?? 6) * 1000;
    // Urutan prioritas: pengumuman event > komen yang antri > balasan salam/sapaan di komen > sapaan masuk/follow/share
    const urgent = greetQueue.find((g) => g.urgent);
    const chatReply = greetQueue.find((g) => g.fromChat);
    const pickGreet = (g) => {
      greetQueue.splice(greetQueue.indexOf(g), 1);
      lastGreet = now;
      greetGap = jitter(greetCfg().minGapSec ?? 6);
      return run(async () => {
        await speak(g.text, await tts.say(g.text, scenario.npc.voice), 'greet', { who: g.who, event: g.event });
        g.after?.();
      });
    };
    if (urgent) return pickGreet(urgent);
    // pengumuman / hasil gimmick (pendek) diselipin di antara giliran
    const gs = gimmicks.takeSpeech();
    if (gs) return run(async () => speak(gs.text, await tts.say(gs.text, scenario.npc.voice), 'greet', { who: gs.who, event: 'gimmick' }));
    // makasih gift (mawar dll) didahulukan dari antrian, biar penyawer langsung disapa
    const giftThanks = greetQueue.find((g) => g.gift);
    if (giftThanks) return pickGreet(giftThanks);
    // celetukan komen melanggar: langsung, biar penonton tahu komennya nggak diabaikan begitu aja
    const viol = greetQueue.find((g) => g.violation);
    if (viol) return pickGreet(viol);
    // lagi rame (antrian jalan terus, cerita sepi nggak pernah keputar): sesekali rekap buat yang baru gabung
    const recapLine = live && busyRecap(now);
    if (recapLine) return run(async () => speak(recapLine, await tts.say(recapLine, scenario.npc.voice), 'greet', { event: 'recap' }));
    if (queue.size) {
      if (!live && queue.list()[0]?.fromLive) return;
      return run(() => serve(queue.next()));
    }
    if (chatReply) return pickGreet(chatReply);
    // "Hi {nama}" yang kelamaan nunggu dibuang, orangnya mungkin udah pergi.
    const stale = greetCfg().staleSec * 1000;
    for (let i = greetQueue.length - 1; i >= 0; i--) {
      const g = greetQueue[i];
      if (g.who?.kind === 'join' && now - g.at > stale) greetQueue.splice(i, 1);
    }
    const next = greetQueue[0];
    if (next && now - lastGreet >= gap) return pickGreet(next);
    if (!live) return;
    if (scenario.scene?.gimmicks?.auto !== false && gimmicks.maybeStart(now)) return;
    if (gimmicks.active()) return; // polling / satu kata lagi buka: NPC & obrolan sepi nunggu
    const npc ={ enabled: true, idleSec: 8, ...(rules.npc || {}) };
    if (!scenario.scene?.cameoCommands && npcEnabled && now - lastActive >= npc.idleSec * 1000) {
      const entry = makeNpc();
      if (entry) return run(() => serve(entry));
    }
    const tips = tipsCfg();
    if (!tips.on || now - lastActive < tips.idleSec * 1000 || now - lastTip < (tipGap || tips.gapSec * 1000)) return;
    // cerita sudah disiapkan duluan (teks + suara): langsung diputar, nggak nunggu AI/TTS = nggak dead air
    if (nextYap && (nextYap.sid !== scenario.id || now - nextYap.at > 5 * 60_000)) nextYap = null; // basi / skenario lain
    if (!nextYap) {
      if (!preparing && now - prepFailAt > 10_000) prepareYap();
      return;
    }
    const y = nextYap;
    nextYap = null;
    lastTip = now;
    tipGap = scenario.id === 'ramalan' ? tips.gapSec * 1000 : jitter(tips.gapSec);
    return run(async () => {
      tipping = true;
      tipCut = false;
      try {
        log(`${y.phase === 'yap' ? '💬 AI ngobrol' : '💡 tips'}: ${y.text}`);
        if (y.phase === 'yap') learner.watch(scenario.id, 'yap', y.text, { topic: y.topic });
        await speak(y.text, y.audio, y.phase);
      } finally {
        tipping = false;
      }
    });
  }

  // ---------- omongan sepi: cerita ala penyiar radio ----------

  let nextYap = null; // { sid, text, audio, phase, at } cerita berikutnya yang sudah siap putar
  let preparing = false;
  let prepFailAt = 0;
  let joinsSinceRecap = 0; // penonton masuk sejak rekap "buat yang baru gabung" terakhir
  const freshNames = new Set(); // nama penonton baru masuk, buat disapa singkat di sela cerita
  let yapCount = 0; // cerita pertama sejak engine nyala = hook pembuka (awal live)
  let lastRecap = Date.now();

  // Kalimat rekap tanpa AI (hemat token) pas antrian rame: ajakan dari scene.yapRecap, kalau nggak ada dari scene.hook.
  function busyRecap(now) {
    const tips = tipsCfg();
    const every = (tips.recapEverySec ?? 180) * 1000;
    if (!every || !queue.size || joinsSinceRecap < (tips.recapJoins ?? 5) || now - lastRecap < every) return null;
    const sc = scenario.scene || {};
    const how = (sc.yapRecap || String(sc.hook || '').replace(/\*/g, '')).trim().replace(/[.!?]+$/, '');
    if (!how) return null;
    lastRecap = now;
    joinsSinceRecap = 0;
    const lines = sc.recapLines?.length ? sc.recapLines : ['Buat yang baru gabung, {how}.', 'Yang baru masuk, {how} ya.', 'Info buat yang baru mampir: {how}.'];
    return fill(pick(lines), { how });
  } // gagal nyiapin (AI/TTS error): tunggu 10 detik sebelum coba lagi, biar nggak boros request

  function tipsCfg() {
    const t = { enabled: true, idleSec: 6, gapSec: 20, prepSec: 12, ai: true, ...(rules.tips || {}), ...(scenario.scene?.tipsRules || {}) };
    const list = scenario.scene?.tips || [];
    const useAi = Boolean(t.ai && ai.enabled() && ai.yap);
    return { ...t, list, useAi, on: Boolean(t.enabled && (list.length || useAi)) };
  }

  // Siapin cerita berikutnya di belakang layar (nggak bikin loket sibuk): dipanggil pas sepi,
  // dan juga pas NPC masih ngomong / lagi jawab penonton supaya begitu sepi langsung ada yang diputar.
  function maybePrepareYap(now) {
    if (preparing || nextYap || paused || hostLive || queue.size || gimmicks.active() || now - prepFailAt < 10_000) return;
    const tips = tipsCfg();
    if (!tips.on) return;
    const gapMs = tipGap || tips.gapSec * 1000;
    if (now - lastTip < Math.max(0, gapMs - tips.prepSec * 1000)) return;
    prepareYap();
  }

  async function prepareYap() {
    const startedIn = session;
    preparing = true;
    const sc0 = scenario; // skenario diganti pas AI mikir: hasilnya dibuang
    try {
      const tips = tipsCfg();
      let text = null;
      let phase = 'yap';
      let topic = null;
      if (tips.useAi) {
        // topik digilir acak, nggak ngulang sebelum semua kebagian (daftar diganti dari admin = mulai ulang)
        const topics = yapTopicList(sc0.scene);
        const key = topics.join('\n');
        if (key !== topicKey || !topicBag.length) {
          topicKey = key;
          topicBag = [...topics].sort(() => Math.random() - 0.5);
        }
        // topik dipilih dari yang belum dibawain, condong ke yang terbukti bikin penonton rame
        // sesekali topiknya dari buku catatan (mis. bacain 3 pengutang terbesar), lihat scene.ledger.yapTop
        const ledgerTopic = ledgerYapTopic(sc0);
        const pickedTopic = ledgerTopic ? null : learner.pickTopic(sc0.id, topicBag);
        if (pickedTopic) topicBag.splice(topicBag.indexOf(pickedTopic), 1);
        topic = ledgerTopic || pickedTopic || 'bebas';
        // penonton baru numpuk: buka dengan rekap "buat yang baru gabung"
        const recap = joinsSinceRecap >= (tips.recapJoins ?? 5);
        // kadang tutup dengan teaser topik berikutnya (beneran dibawain habis ini), biar penonton nunggu
        // hook: cerita pertama (awal live) & pas banyak penonton baru = hook pembuka, sisanya ditutup hook ajakan
        const hook = yapCount === 0 || recap ? 'open' : 'close';
        const teaser = hook === 'open' && topicBag.length && Math.random() < (tips.teaserChance ?? 0.4) ? topicBag[topicBag.length - 1] : null;
        // selang-seling: tiap cerita kedua, sapa singkat maks 2 penonton yang baru masuk
        const greetNames = yapCount % 2 === 1 && freshNames.size ? [...freshNames].slice(-2).map((n) => `kak ${n}`) : [];
        greetNames.forEach((n) => freshNames.delete(n.slice(4)));
        yapCount++;
        text = await ai.yap({ scenario: sc0, topic, recap: false, teaser, hook, greetNames, examples: learner.examples(sc0.id, 'yap', 1), recent: yapHistory, served: sc0.scene?.yapMentionTickets === false ? [] : history.filter((h) => !h.crisis) });
        if (text && recap) {
          joinsSinceRecap = 0;
          lastRecap = Date.now();
        }
      }
      if (!text) {
        // AI mati/gagal: kalimat cadangan skenario, diacak tapi nggak ngulang sebelum semua kebagian
        // pas sepi NPC bercerita, bukan nyapa: kalimat ber-{name} nggak dipakai
        const usable = tips.list.filter((t) => !t.includes('{name}'));
        if (!usable.length) return;
        if (!tipBag.length) tipBag = [...usable].sort(() => Math.random() - 0.5);
        text = fill(tipBag.pop(), { name: 'kak' });
        phase = 'tip';
      }
      if (scenario.id !== sc0.id) return;
      const audio = await tts.say(text, sc0.npc.voice);
      if (scenario.id !== sc0.id) return;
      if (!audio && tts.enabled) return log('💬 cerita dilewati, suaranya gagal dibuat (coba cerita lain)');
      yapHistory.push(text);
      if (yapHistory.length > 6) yapHistory.shift();
      if (startedIn === session) nextYap = { sid: sc0.id, text, audio, phase, topic, at: Date.now() };
    } catch (err) {
      log(`💬 gagal nyiapin cerita: ${err.message}`);
    } finally {
      preparing = false;
      if (!nextYap) prepFailAt = Date.now();
    }
  }

  async function run(job) {
    busy = true;
    try {
      await job();
    } catch (err) {
      log(`error di loket: ${err.message}`);
    }
    current = null;
    busy = false;
    lastActive = Date.now();
    pushState();
    setTimeout(tick, 600);
  }

  function shooNpc() {
    if (tipping) {
      // penonton asli datang: tips/obrolan dipotong, langsung layani
      tipping = false;
      tipCut = true;
      broadcast({ type: 'shush' });
      return skip();
    }
    if (!current?.entry.npc || cutNpc) return;
    cutNpc = true;
    broadcast({ type: 'shush' });
    skip();
  }

  // ---------- buku catatan (scene.ledger) ----------
  // remember: { tag: "nama_data" } = nilai tag terakhir penonton ini dikirim ke AI (khodam kemarin)
  // sum     : { tag: "nama_data" } = tag angka dijumlah per penonton (total utang), dikirim ke AI
  // avoid   : { tag: "nama_data" } = nilai tag terakhir dari siapa pun, biar AI nggak ngulang
  // Biro jodoh (scene.matchmaker.on): cuma penonton yang minta jodoh yang dipasangkan, gender dari omongannya sendiri.
  const matchmaker = createMatchmaker({ windowMin: () => scenario?.scene?.matchmaker?.windowMin });
  function jodohContext(s, entry) {
    if (!s.scene?.matchmaker?.on || entry.npc) return {};
    const r = matchmaker.note({ id: entry.userId ?? entry.id, name: entry.name }, entry.reason);
    if (!r) return {};
    const kata = { m: 'cowok', f: 'cewek' };
    let note;
    if (r.status === 'ask-gender') note = 'Penonton ini minta dijodohkan, tapi belum bilang dia cowok atau cewek. Tanyakan dulu dengan lucu (suruh jawab di komen: cowok / cewek), baru nanti dijodohkan. Jangan menebak dari namanya.';
    else if (r.status === 'unknown') note = 'Penonton ini nanya soal jodoh tapi belum bilang dia cowok atau cewek (sudah pernah kamu tanya). Jangan tanya lagi: kasih ramalan jodoh yang lucu saja tanpa menyebut nama orang lain.';
    else if (r.status === 'none') note = `Penonton ini (${kata[r.gender]}) minta dijodohkan, tapi belum ada penonton lain yang cocok yang juga minta jodoh. Bilang jodohnya belum nongol di live ini, suruh ajak teman nonton atau tunggu, sambil tetap kasih ramalan jodoh yang lucu. Jangan mengarang nama orang.`;
    else if (r.again) note = `Penonton ini sudah kamu jodohkan dengan ${r.partner.name} (${kata[r.partner.gender]}), yang juga ada di live ini. Ingatkan dengan lucu, sebut nama ${r.partner.name}, suruh mereka saling sapa di komen.`;
    else note = `Jodohkan penonton ini dengan ${r.partner.name} (${kata[r.partner.gender]}), penonton lain di live ini yang juga minta jodoh. Sebut nama ${r.partner.name}, umumkan dengan heboh dan lucu ala mbah dukun, ajak keduanya saling sapa di komen. Tetap sopan: tanpa hal seksual atau merendahkan.`;
    log(`💘 ${entry.name}: biro jodoh ${r.status}${r.partner ? ` → ${r.partner.name}` : ''}`);
    return { biro_jodoh: note };
  }

  function ledgerContext(s, entry) {
    const L = s.scene?.ledger;
    const uid = entry.userId ?? entry.id;
    if (!L || uid == null) return {};
    const rec = ledger.get(s.id, uid);
    const out = {};
    for (const [tag, label] of Object.entries(L.remember || {})) if (rec?.last?.[tag]) out[label] = rec.last[tag];
    for (const [tag, label] of Object.entries(L.sum || {})) if (rec?.sum?.[tag]) out[label] = rec.sum[tag];
    for (const [tag, label] of Object.entries(L.avoid || {})) {
      const list = ledger.recent(s.id, tag, Number(L.avoidSize) || 12);
      if (list.length) out[label] = [...new Set(list)];
    }
    return out;
  }
  function saveTags(s, entry, tags) {
    const L = s.scene?.ledger;
    const uid = entry.userId ?? entry.id;
    entry.tags = { ...tags };
    if (!L || uid == null || !Object.keys(tags).length) return;
    const sumKeys = Object.keys(L.sum || {});
    const rec = ledger.record(s.id, uid, entry.name, tags, sumKeys);
    for (const k of sumKeys) if (rec.sum[k]) entry.tags[`${k}Total`] = rec.sum[k];
    log(`📒 ${entry.name}: ${Object.entries(tags).map(([k, v]) => `${k}=${v}`).join(', ')}`);
  }
  // scene.yapSeasonal { until: "2027-01-31", topics: [...] }: ikut digilir sampai tanggal itu, lewat = otomatis berhenti
  function yapTopicList(sc = {}) {
    const ok = (t) => typeof t === 'string' && t.trim();
    const base = (sc.yapTopics || []).filter(ok);
    const se = sc.yapSeasonal;
    const active = se?.until && Date.now() <= new Date(`${se.until}T23:59:59`).getTime();
    return active ? [...base, ...(se.topics || []).filter(ok)] : base;
  }
  // scene.ledger.yapTop { tag, every, topic }: tiap cerita ke-N, topiknya daftar teratas buku catatan ({list})
  function ledgerYapTopic(s) {
    const Y = s.scene?.ledger?.yapTop;
    if (!Y?.tag || !Y.topic) return null;
    const every = Math.max(2, Number(Y.every) || 5);
    if (yapCount % every !== every - 1) return null;
    const top = ledger.top(s.id, Y.tag, 3);
    if (!top.length) return null;
    return Y.topic.replace('{list}', top.map((t) => `${t.name} (${t.value} rupiah)`).join(', '));
  }

  function makeNpc() {
    const sc = scenario.scene || {};
    if (!sc.npcReasons?.length) return null;
    const name = pick(sc.npcNames?.length ? sc.npcNames : DEFAULT_NPC_NAMES);
    return { userId: 'npc', name, reason: pick(sc.npcReasons), ticket: 'NPC', priority: 0, approvalBonus: 0, vip: false, gifted: false, npc: true };
  }

  async function serve(entry) {
    const startedIn = session;
    const started = Date.now();
    const s = scenario;
    cutNpc = false;
    const vars = { name: entry.name, reason: entry.reason, ticket: entry.ticket };
    const cfg = moodCfg();
    const moodBonus = cfg.goal ? (cfg.maxApprovalBonus * Math.min(mood.value, cfg.goal)) / cfg.goal : 0;
    // scene.likeBoost (opsional): sudah tap layar sekian kali di live ini = peluang disetujui naik
    const lb = s.scene?.likeBoost;
    entry.likeBoosted = Boolean(lb?.likes) && !entry.npc && (board.like.get(entry.userId)?.value || 0) >= lb.likes;
    const likeBonus = entry.likeBoosted ? Number(lb.bonus) || 0 : 0;
    const approved = entry.crisis || s.alwaysApprove || entry.vip || eventActive() || Math.random() < Math.min(rules.maxApproval ?? 0.95, (rules.baseApproval ?? 0.5) + entry.approvalBonus + moodBonus + likeBonus);

    // Jawaban disiapkan paralel selagi NPC memanggil nomor.
    // Komen penonton dibacakan pakai suara lain (rules.tts.viewerVoice), Om Sans cukup manggil nama.
    const viewerVoice = rules.tts?.viewerVoice;
    // scene.readComment per skenario: 'always' (default) | 'gift' (cuma penyawer) | 'never'
    // Ramalan membacakan semua pertanyaan yang lolos moderasi.
    const readMode = s.id === 'ramalan' ? s.scene.readComment : rules.tts?.readComment || s.scene?.readComment || 'always';
    // scene.readCommentLikes (opsional): tap layar sebanyak ini di live ini = komen juga dibacakan
    const likeMin = Number(s.scene?.readCommentLikes) || 0;
    const likedEnough = !entry.npc && likeMin > 0 && (board.like.get(entry.userId)?.value || 0) >= likeMin;
    entry.reader = entry.gifted ? 'gift' : likedEnough ? 'like' : null;
    const readAllowed = readMode === 'always' || (readMode === 'gift' && Boolean(entry.reader));
    const readByViewer = Boolean(viewerVoice) && readAllowed && !entry.crisis && !entry.npc && Boolean(entry.reason);
    const callText = fill(
      entry.crisis ? pick(s.scene?.crisisCall || DEFAULT_CRISIS.call)
        : readByViewer ? pick((entry.reader === 'like' && s.scene?.callShortLike) || (!entry.reader && s.scene?.callShortFree) || s.scene?.callShort || DEFAULT_CALL_SHORT)
        : entry.npc && s.scene?.npcCallLines?.length ? pick(s.scene.npcCallLines)
        : pick(callPool(s, readMode)),
      vars,
    );
    current = { entry, phase: 'call', line: callText, approved: null };
    pushState();

    // jawaban AI baru dibuat kalau komennya lolos cek (nggak buang token buat komen terlarang)
    // admit() bisa memulai serve sebelum enqueue memasang modCheck pada tiket.
    const allowed = Promise.resolve().then(() => entry.modCheck ?? true)
      .then(ok => ok && startedIn === session && scenario.id === s.id);
    const linePromise = allowed.then(ok => {
      if (!ok) return '';
      if (['warung', 'curhat'].includes(s.scene?.room) && !entry.crisis && current?.entry === entry) {
        current.orderText = entry.reason;
        pushState();
        if (!entry.npc) gimmicks.openLantern({ id: entry.userId ?? entry.id, name: firstName(entry.name), ticket: entry.ticket });
      }
      return makeLine(s, entry, approved, vars);
    })
      .then(async line => ({ line, audio: line && startedIn === session ? await tts.say(line, s.npc.voice) : null }));
    const callAudio = tts.say(callText, s.npc.voice);
    const askAudio = readByViewer ? allowed.then(ok => ok ? tts.say(entry.reason, viewerVoice) : null) : null;
    const intro = await callAudio;
    if (startedIn !== session || scenario.id !== s.id) return;
    await speak(callText, intro, 'call');
    if (startedIn !== session || (entry.npc && cutNpc) || scenario.id !== s.id) return;
    // cek AI di belakang belum selesai: tunggu dulu sebelum komennya dibacakan. Melanggar = batal.
    if (!(await allowed)) {
      if (startedIn !== session || scenario.id !== s.id) return;
      const v = violationLine(true);
      await speak(v, await tts.say(v, s.npc.voice), 'greet', { event: 'violation' });
      return;
    }
    if (readByViewer) {
      const audio = await askAudio;
      if (startedIn !== session || scenario.id !== s.id) return;
      await speak(entry.reason, audio, 'ask', { ticket: entry.ticket, who: { name: entry.name, avatar: entry.avatar || null } });
    }

    const { line, audio } = await linePromise;
    if (startedIn !== session) return;
    if (scenario.id !== s.id) return; // skenario diganti: jawaban persona lama nggak dibacakan
    current = { ...current, entry, phase: 'verdict', line, approved, verdict: approved ? s.verdicts.approved : s.verdicts.rejected, tags: entry.tags || null, card: closingCard(s, entry) };
    pushState();
    // Penonton biasanya ngasih semangat pas jawaban dibacakan: buka jendelanya dari sini.
    if (!entry.npc && !entry.crisis) gimmicks.afterServe({ id: entry.userId ?? entry.id, name: firstName(entry.name) });
    if (entry.aiLine) learner.watch(s.id, 'reply', line);
    await speak(line, audio, 'verdict');

    const minMs = (rules.limits?.minServeSec || 6) * 1000;
    const cardMs = current.card ? (Number(s.scene.card.holdSec) || 5) * 1000 : 0; // tamu berikutnya nunggu kartunya selesai tampil
    const rest = entry.npc && cutNpc ? 0 : Math.max(cardMs, minMs - (Date.now() - started));
    if (rest > 0) await sleep(rest);
    gimmicks.closeLantern(entry.ticket);

    if (!entry.npc) {
      stats.served++;
      servedAt.set(entry.userId ?? entry.id, Date.now());
      servedCount.set(entry.userId ?? entry.id, (servedCount.get(entry.userId ?? entry.id) || 0) + 1);
      if (servedCount.size > 5000) servedCount.clear();
    }
    history.unshift({ ticket: entry.ticket, name: entry.name, reason: entry.reason, verdict: current.verdict, approved, npc: Boolean(entry.npc), crisis: Boolean(entry.crisis) });
    history.length = Math.min(history.length, HISTORY_SIZE);
  }

  // Komen nggak dibacakan (readComment never): kalimat panggilan yang nyebut {reason} dilewati.
  function callPool(s, readMode) {
    const all = [].concat(s.callLine || []);
    if (readMode !== 'never') return all.length ? all : ['Kak {name}, sini.'];
    const clean = all.filter((l) => !l.includes('{reason}'));
    return clean.length ? clean : ['Kak {name}, sini sini, giliranmu.', 'Nah, kak {name}. Yuk, aku dengerin.'];
  }

  // Kartu penutup (scene.card): isi dari tag AI, atau kalimat cadangan. NPC dan pesan krisis tidak pernah dapat kartu.
  function closingCard(s, entry) {
    const c = s.scene?.card;
    if (!c || entry.npc || entry.crisis) return null;
    const text = entry.tags?.[c.tag] || (c.fallback?.length ? pick(c.fallback) : '');
    return text ? { text } : null;
  }

  async function makeLine(s, entry, approved, vars) {
    if (entry.crisis) return fill(pick(s.scene?.crisisLines || DEFAULT_CRISIS.lines), vars);
    // NPC selalu pakai template: hemat biaya AI.
    const aiAllowed = !entry.npc && ai.enabled() && (process.env.AI_ONLY_FOR_GIFTERS !== 'true' || entry.gifted);
    if (aiAllowed) {
      const history = memoryCfg().turns ? recall(s, entry) : [];
      const conversation = s.id === 'ramalan';
      const tips = conversation ? [] : tipBank.relevant(s.id, entry.reason);
      const useLedger = !conversation || /kh[o0]dam|kodam|peliharaan gaib/i.test(entry.reason);
      const text = await ai.reply({
        scenario: s, entry, approved, history, tips,
        ...(!conversation && { recent: recentReplies, examples: learner.examples(s.id, 'reply') }),
        extra: { ...(useLedger && ledgerContext(s, entry)), ...jodohContext(s, entry) },
        onTags: (tags) => saveTags(s, entry, tags),
        onTip: (tip) => {
          const saved = tipBank.add(s.id, tip, entry.reason);
          if (saved) log(`💡 bank tips ${saved.fresh ? '+baru' : `x${saved.uses}`}: ${saved.tip}`);
        },
      });
      if (text && tips.length) log(`📚 ${entry.name}: pakai ${tips.length} tips dari bank`);
      if (text) {
        recentReplies.push(text);
        if (recentReplies.length > 4) recentReplies.shift();
        remember(s, entry, text);
        if (history.length) log(`🧵 ${entry.name}: lanjutan obrolan (${history.length} sebelumnya)`);
        entry.aiLine = true;
        log(`🤖 ${entry.ticket} ${entry.name} → ${approved ? s.verdicts.approved : s.verdicts.rejected} (AI): ${text}`);
        return text;
      }
    }
    if (s.id === 'ramalan' && !entry.npc) {
      log(`[ramalan] ${entry.ticket} jawaban AI tidak tersedia`);
      if (/^(halo+|hai+|hi+|pagi|siang|sore|malam)( mbah)?[!. ]*$/i.test(entry.reason)) return 'Halo, Kak! Mau ngobrol apa sama Mbah?';
      if (/^(makasih|terima kasih|thanks)( mbah)?[!. ]*$/i.test(entry.reason)) return 'Sama-sama, Kak!';
      return 'Maaf, Kak, Mbah belum bisa jawab sekarang. Coba tanya lagi sebentar ya.';
    }
    const line = fill(pick((entry.vip && s.templates.vip) || (entry.reader && s.templates.gifted) || (approved ? s.templates.approved : s.templates.rejected)), vars);
    if (!entry.npc) log(`📄 ${entry.ticket} ${entry.name} → ${approved ? s.verdicts.approved : s.verdicts.rejected} (template${aiAllowed ? ', AI nggak jawab' : ''}): ${line}`);
    return line;
  }

  // Tunggu overlay selesai memutar audio; kalau nggak ada overlay / audio, pakai perkiraan durasi.
  function speak(text, audio, phase, extra = {}) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    text = adapt(text);
    broadcast({ type: 'speak', id, text, audio, phase, ...extra });
    const estimate = Math.min(20_000, 1200 + text.length * 75);
    if (!audio || !hasOverlay()) return sleep(estimate);
    return new Promise((resolve) => {
      const timer = setTimeout(done, estimate + 4000);
      function done() {
        clearTimeout(timer);
        speakWaiters.delete(id);
        resolve();
      }
      speakWaiters.set(id, done);
    });
  }

  // Komentator halaman game (battle dll): halaman minta ngomong, engine bikin suara & kirim ke overlay.
  // Satu-satu; kalau lagi ngomong, kalimat biasa dibuang, kalimat penting (prio) antri urut
  // (maks 3, yang udah nunggu lebih dari 8 detik dibuang biar nggak basi, misal "K.O.!" pas ronde baru udah mulai).
  let gameTalking = false;
  const gameQueue = [];
  async function gameSay(text, prio = false) {
    if (!isGame()) return;
    const line = cleanText(String(text || ''), 200);
    if (!line) return;
    if (gameTalking) {
      if (prio) {
        gameQueue.push({ line, at: Date.now() });
        if (gameQueue.length > 3) gameQueue.shift();
      }
      return;
    }
    gameTalking = true;
    try {
      const voice = scenario.npc?.voice;
      await speak(line, await tts.say(line, voice).catch(() => null), 'game');
    } catch (err) {
      console.warn(`[engine] komentator gagal: ${err.message}`);
    } finally {
      gameTalking = false;
      while (gameQueue.length && Date.now() - gameQueue[0].at > 8000) gameQueue.shift();
      const next = gameQueue.shift();
      if (next) gameSay(next.line, true);
    }
  }

  function onSpoken(id) {
    speakWaiters.get(id)?.();
  }

  // ---------- kontrol admin ----------

  function setScenario(id) {
    scenario = loadScenario(id);
    // omongan skenario lama jangan kebawa: riwayat obrolan AI dikosongkan, yang lagi ngomong dipotong
    yapHistory.length = 0;
    if (tipping || current) {
      tipCut = true;
      cutNpc = true;
      broadcast({ type: 'shush' });
      skip();
    }
    // antrian TIDAK dikosongkan di sini (admin punya tombol "Kosongkan antrian" sendiri)
    history.length = 0;
    greetQueue.length = 0; // kalimat skenario lama jangan ikut kebawa
    tipBag = [];
    nextYap = null; // cerita skenario lama yang sudah disiapin dibuang
    prepFailAt = 0;
    gimmicks.reset();
    log(`skenario diganti ke ${id}`);
    pushState();
  }

  function skip() {
    for (const done of speakWaiters.values()) done();
  }

  function clear() {
    queue.reset();
    pushState();
  }

  function setChatMode(mode) {
    rules.chat = { ...(rules.chat || {}), mode: mode === 'command' ? 'command' : 'any' };
    log(`mode antri: ${rules.chat.mode === 'any' ? 'semua komen' : 'pakai perintah'}`);
    pushState();
  }

  function setNpc(value) {
    if (scenario.scene?.cameoCommands) {
      cameosEnabled = Boolean(value);
      return pushState();
    }
    npcEnabled = Boolean(value);
    log(`NPC otomatis ${npcEnabled ? 'nyala' : 'mati'}`);
    pushState();
  }

  function forceEvent() {
    if (!eventActive()) startEvent();
  }

  // Host ngomong langsung (tombol admin): NPC pamit, loket dijeda, overlay nunjukin host lagi ngobrol.
  // Selesai: NPC balik lagi. TikTok menilai live yang sepenuhnya otomatis sebagai konten pasif.
  function setHostLive(value, { auto = false } = {}) {
    const on = Boolean(value);
    if (on === hostLive) return;
    if (!on) clearTimeout(autoEndTimer);
    hostLive = on;
    hostAuto = on && auto;
    hostRemindAt = Date.now();
    const all = { ...DEFAULT_HOST, ...(scenario.scene?.hostLines || {}) };
    const endingAuto = !on && wasAuto;
    const lines = auto || endingAuto ? { start: all.autoStart, end: all.autoEnd } : all;
    wasAuto = hostAuto;
    if (on) {
      greetQueue.unshift({ text: pick(lines.start), urgent: true, event: 'host', after: () => { if (hostLive) { paused = true; pushState(); } } });
      if (!auto) log('🎤 host ngomong langsung, NPC diam');
    } else {
      paused = false;
      greetQueue.unshift({ text: pick(lines.end), urgent: true, event: 'host' });
      log(endingAuto ? '☕ jeda otomatis selesai, NPC lanjut' : '🎤 host selesai, NPC lanjut');
    }
    pushState();
    tick();
  }

  // Jeda otomatis acak (rules.host.auto): NPC pamit istirahat sebentar lalu balik sendiri.
  // Komen tetap masuk antrian selama jeda. Host tetap bisa pakai tombol "Host ngomong" kapan aja.
  let wasAuto = false;
  let autoEndTimer = null;
  const between = ([a, b]) => a + Math.random() * Math.max(0, b - a);
  const autoCfg = () => ({ enabled: false, everyMin: [12, 20], sec: [35, 60], ...(rules.host?.auto || {}) });
  let nextAutoAt = Date.now() + between(autoCfg().everyMin) * 60_000;
  setInterval(() => {
    if (scenario.id === 'ramalan') return;
    const c = autoCfg();
    if (!live || !c.enabled || hostLive || busy || paused || !hasOverlay()) return;
    if (Date.now() < nextAutoAt) return;
    nextAutoAt = Date.now() + between(c.everyMin) * 60_000;
    const sec = Math.round(between(c.sec));
    log(`☕ jeda otomatis ${sec} detik`);
    setHostLive(true, { auto: true });
    autoEndTimer = setTimeout(() => { if (hostAuto) setHostLive(false); }, sec * 1000);
  }, 5000);

  // Pengingat ke panel admin (nggak tampil di overlay): waktunya host nyapa langsung.
  let hostRemindAt = Date.now();
  setInterval(() => {
    const every = Number(rules.host?.remindMin ?? 15);
    if (!live || !every || hostLive || !hasOverlay()) return;
    if (Date.now() - hostRemindAt < every * 60_000) return;
    hostRemindAt = Date.now();
    broadcast({ type: 'admin-note', text: `🎤 Sudah ${every} menit Mbah sendirian. Waktunya host nyapa langsung (tombol "Host ngomong").` });
  }, 30_000);

  function setPaused(value) {
    paused = Boolean(value);
    pushState();
    if (!paused) tick();
  }

  // ---------- state ke overlay ----------

  // daftar gift buat panel samping overlay: gabungan prioritas antrian (rules.gifts) + aksi NPC (rules.giftActions)
  const GIFT_COINS = { Rose: 1, 'Finger Heart': 5, TikTok: 1, GG: 1, 'Ice Cream Cone': 1, Donut: 30, Perfume: 20 };
  function giftMenu() {
    const npc = scenario.npc?.name || 'NPC';
    // scene.giftMenu (opsional): daftar gift khusus skenario, menggantikan daftar otomatis dari rules
    if (Array.isArray(scenario.scene?.giftMenu)) return scenario.scene.giftMenu.map((r) => ({ icon: r.icon || '🎁', title: String(r.title || '').replaceAll('{npc}', npc), sub: r.sub || '' }));
    const rows = new Map();
    // rank: 0 = aksi NPC (paling menarik), 1 = VIP, 2 = prioritas antri biasa, 3 = like
    const add = (m, icon, title, rank) => {
      if (!m) return;
      const key = m.name ? `n:${m.name}` : `m:${m.minDiamonds || 0}`;
      const coins = m.name ? GIFT_COINS[m.name] || 0 : m.minDiamonds || 0;
      const row = rows.get(key) || { icon, coins, rank, sub: m.name ? `${m.name}${coins ? ` • ${coins} koin` : ''}` : `${coins}+ koin`, titles: [] };
      row.titles.push(title);
      row.rank = Math.min(row.rank, rank);
      rows.set(key, row);
    };
    const acts = giftActCfg();
    if (scenario.scene?.room === 'warung') {
      const menu = [];
      const party = acts.list.find(a => a.action === 'party')?.match.minDiamonds;
      const dance = acts.list.find(a => a.action === 'joget' && a.match.minDiamonds)?.match.minDiamonds;
      const vip = rules.gifts?.find(g => g.vip)?.match.minDiamonds;
      if (acts.enabled && dance) menu.push({ icon: '🕺', title: `${npc} joget`, sub: `Total ${party ? dance + '–' + (party-1) : dance + '+'} koin` });
      if (acts.enabled && party) menu.push({ icon: '🎉', title: 'Pesta bareng', sub: `Total ${party}+ koin` });
      if (vip) menu.push({ icon: '👑', title: 'Antrean VIP', sub: `${vip}+ koin per gift` });
      return menu.slice(0, Number(rules.giftMenu?.max) || menu.length);
    }
    if (acts.enabled !== false) for (const a of acts.list || []) if (a.label) add(a.match, a.icon || '🎁', a.label.replaceAll('{npc}', npc), 0);
    for (const g of rules.gifts || []) if (g.label) add(g.match, g.icon || '🎁', g.vip ? `${g.label}, antri paling depan` : `Antri +${g.priority || 0}`, g.vip ? 1 : 2);
    const all = [...rows.values()];
    if (rules.likes?.every) all.push({ icon: '❤️', coins: -1, rank: 3, sub: `Tap ${rules.likes.every} like`, titles: [`Antri +${rules.likes.priority || 1}`] });
    const max = Number(rules.giftMenu?.max) || all.length; // cuma tampilkan yang paling menarik
    return all
      .sort((a, b) => a.rank - b.rank || a.coins - b.coins)
      .slice(0, max)
      .sort((a, b) => a.coins - b.coins)
      .map((r) => ({ icon: r.icon, title: r.titles.join(' + '), sub: r.sub }));
  }

  function snapshot() {
    const list = queue.list();
    return {
      type: 'state',
      // legenda gift untuk overlay, langsung dari rules.json (urut dari yang termurah)
      tiers: (rules.gifts || [])
        .filter((g) => g.label && (g.match?.minDiamonds || g.match?.name))
        .map((g) => ({ label: g.label, min: g.match.minDiamonds || 0, gift: g.match.name || null, vip: Boolean(g.vip), priority: g.priority || 0 }))
        .sort((a, b) => a.min - b.min),
      likeEvery: rules.likes?.every || 0,
      giftMenu: giftMenu(),
      joinMode: anyComment() ? 'any' : 'command',
      scenario: {
        id: scenario.id,
        title: scenario.title,
        subtitle: scenario.subtitle,
        command: scenario.command,
        verdicts: scenario.verdicts,
        npc: scenario.npc,
        theme: scenario.theme,
        scene: scenario.scene || {},
      },
      queue: list.slice(0, 12).map(publicEntry),
      queueSize: list.length,
      current: current && { ...current, entry: publicEntry(current.entry) },
      history,
      stats,
      paused,
      hostLive,
      hostAuto,
      npcEnabled: scenario.scene?.cameoCommands ? cameosEnabled : npcEnabled,
      live,
      leaderboard: (() => {
        const c = boardCfg();
        if (!c.enabled) return null;
        return { spenders: topOf(board.spend, c.minDiamonds, c.size), likers: topOf(board.like, c.minLikes, c.size), minLikes: c.minLikes };
      })(),
      mood: {
        value: Math.round(mood.value),
        goal: moodCfg().goal,
        eventLeft: Math.max(0, Math.ceil((mood.eventUntil - Date.now()) / 1000)),
        title: scenario.scene?.event?.title || DEFAULT_EVENT.title,
      },
      ai: ai.enabled(),
      gimmick: gimmicks.view(),
    };
  }

  // Dibatasi supaya banjir like nggak bikin overlay berat.
  function pushState() {
    if (stateTimer) return;
    stateTimer = setTimeout(() => {
      stateTimer = null;
      broadcast(snapshot());
    }, 150);
  }

  function toast(kind, text, extra = {}) {
    broadcast({ type: 'toast', kind, text: adapt(text), ...extra });
  }

  return {
    onChat,
    setLive,
    get live() { return live; },
    onGift,
    onLike,
    onSocial,
    onJoin,
    onSpoken,
    gameSay,
    setNpc,
    forceEvent,
    startGimmick: (kind) => gimmicks.start(kind),
    resetBoard,
    onLiveRoom,
    setChatMode,
    setScenario,
    skip,
    clear,
    setPaused,
    setHostLive,
    snapshot,
    get scenarioId() {
      return scenario.id;
    },
  };
}

const BOARD_PATH = path.join(ROOT, 'data', 'leaderboard.json');
const isSimId = (id) => String(id).startsWith('sim-');
function loadBoard() {
  const toMap = (obj) => new Map(Object.entries(obj || {}).filter(([id, r]) => !isSimId(id) && r?.name && Number.isFinite(r.value)));
  try {
    const data = JSON.parse(fs.readFileSync(BOARD_PATH, 'utf8'));
    return { room: data.room || null, spend: toMap(data.spend), like: toMap(data.like) };
  } catch {
    return { spend: new Map(), like: new Map() }; // belum ada file / rusak: mulai dari nol
  }
}

function publicEntry(e) {
  return {
    ticket: e.ticket,
    name: e.name,
    avatar: e.avatar,
    reason: e.reason,
    priority: e.priority,
    vip: e.vip,
    gifted: e.gifted,
    npc: Boolean(e.npc),
  };
}

// "dewi_lestari99 🌸" -> "Dewi", "BUDI SANTOSO" -> "Budi". Nama nggak kebaca -> nama lengkap.
function firstName(full) {
  const word = String(full).split(/[\s_.\-|·•]+|\d+/).find((w) => /\p{L}{2,}/u.test(w));
  if (!word) return full;
  const clean = word.replace(/[^\p{L}']/gu, '');
  if (clean.length < 2) return full;
  return clean[0].toUpperCase() + (clean === clean.toUpperCase() ? clean.slice(1).toLowerCase() : clean.slice(1));
}

const DEFAULT_NPC_NAMES =['Pak Dadang', 'Mbak Sinta', 'Kang Asep', 'Bu Yati', 'Mas Bowo'];
// Komen yang isinya cuma salam/sapaan/basa-basi -> 'salam' | 'hello' | null.
// Kalau ada isi lain ("assalamualaikum printer rusak"), tetap null supaya jadi tiket.
const SALAM_RE = /^(as+a?la+m+u?a?la[iy]?ku+m+|as+alamu+alaikum|askum|asw|ass?ww?|salam|samlekom|samlikum|waalaikumsalam|wa'?alaikumsalam)$/;
const HELLO_WORDS = new Set(['halo', 'hallo', 'haloo', 'hai', 'hay', 'hi', 'hii', 'hello', 'helo', 'p', 'pp', 'permisi', 'misi', 'pagi', 'siang', 'sore', 'malam', 'malem', 'met', 'selamat', 'woi', 'woy', 'oi', 'hadir', 'absen', 'nyimak', 'mampir', 'izin', 'ijin', 'wr', 'wb', 'warahmatullahi', 'wabarakatuh', 'warahmatullah', 'yo', 'yoo', 'hy', 'ola']);
const NOISE = new Set(['wkwk', 'wkwkwk', 'wkwkwkwk', 'haha', 'hahaha', 'hehe', 'hihi', 'awokawok', 'anjay', 'mantap', 'mantul', 'keren', 'gas', 'gass', 'gaskeun', 'gg', 'ok', 'oke', 'okee', 'sip', 'siap', 'nice', 'lol', 'lucu', 'kocak', 'ngakak', 'up', 'test', 'tes', 'cek', 'mantab', 'ya', 'iya', 'yaa', 'y', 'oh', 'ohh', 'wow', 'anjir', 'njir', 'asik', 'asyik', 'bisa']);
const FILLER = new Set(['bang', 'bg', 'kak', 'ka', 'kk', 'min', 'mimin', 'bro', 'sis', 'gan', 'om', 'pak', 'bu', 'mas', 'mbak', 'semua', 'semuanya', 'guys', 'gais', 'all', 'everyone', 'teman', 'teman2', 'kawan', 'dong', 'ya', 'yah', 'nih', 'deh', 'aja', 'juga', 'jg', 'lagi', 'lg', 'ges']);
function smallTalk(text) {
  const words = String(text).toLowerCase().normalize('NFKD').replace(/[^a-z0-9'\s]/g, ' ').split(/\s+/).filter(Boolean);
  if (!words.length) return 'noise'; // cuma emoji / simbol
  if (words.length > 8) return null;
  let salam = false, hello = false;
  for (const w0 of words) {
    const w = w0.replace(/(.)\1+/g, '$1'); // "oiii" -> "oi", "haloo" -> "halo"
    if (SALAM_RE.test(w0)) salam = true;
    else if (HELLO_WORDS.has(w0) || HELLO_WORDS.has(w)) hello = true;
    else if (/^(wk)+w?k?$|^(ha)+h?$|^(he)+$/.test(w) || NOISE.has(w0) || NOISE.has(w)) continue;
    else if (!FILLER.has(w0) && !FILLER.has(w)) return null;
  }
  return salam ? 'salam' : hello ? 'hello' : 'noise';
}

// Kata kunci topik krisis (bunuh diri / menyakiti diri). Sengaja luas: lebih baik salah tangkap
// lalu dijawab lembut, daripada pesan serius dibalas candaan AI.
const CRISIS_RE = /(bunuh\s*diri|bundir|(ingin|pengen|pengin|pingin|mau|mending|lebih baik)\s*(mati|ma+ti aja|ga\s*ada)|akhiri\s*hidup|mengakhiri\s*hidup|(nyakitin|menyakiti|lukai|melukai)\s*diri|self\s*-?\s*harm|sayat\s*(tangan|nadi)|gantung\s*diri|minum\s*(racun|baygon|obat\s*nyamuk|pembasmi|cairan\s*pembersih)|lompat\s*dari\s*(gedung|jembatan|atap)|(ga|gak|nggak|tidak|ngga)k?\s*mau\s*hidup|(capek|cape|capai|lelah)\s*hidup|hidup\s*(ga|gak|nggak|tidak)\s*ada\s*artinya)/i;
function isCrisis(text) {
  return CRISIS_RE.test(String(text || ''));
}
// Link, nomor HP, promo judi/akun. Komen begini nggak dijadikan tiket dan nggak dibacakan.
const SPAM_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|id|xyz|io|me|ly|co)\b|wa\.me|t\.me|bit\.ly|\b(\+?62|0)8\d[\d\s.-]{7,}|\b(slot|gacor|maxwin|judol|togel|scatter|zeus|depo\s*\d|wd\s*\d)\b|follow\s*(back|balik)|folback|folbek|cek\s*(bio|profil)|link\s*(di\s*)?bio|klik\s*(link|bio)|open\s*(bo|vcs|jasa)|\bvcs\b)/i;
const DEFAULT_CALL_SHORT = ['Kak {name}, silakan.', 'Iya kak {name}?', 'Kak {name}, gimana?'];
const DEFAULT_CRISIS = {
  call: ['Kak {name}, saya baca pesan kamu.'],
  lines: ['Kak {name}, makasih udah mau cerita, kamu nggak sendirian. Tolong hubungi orang yang kamu percaya, atau layanan Sejiwa di 119 ekstensi 8. Mereka siap dengerin kamu.'],
};
const DEFAULT_GREET = {
  join: ['Halo {name}, selamat datang.'],
  follow: ['Makasih follow-nya {name}!'],
  share: ['Makasih udah share {name}!'],
  salam: ['Waalaikumsalam kak {name}, ada yang bisa dibantu?'],
  hello: ['Halo kak {name}, ada yang bisa dibantu?'],
};
// kalimat makasih gift kalau skenario nggak punya scene.giftLines
const DEFAULT_HOST = {
  start: ['Bentar ya, host mau ngobrol langsung sama kalian.'],
  end: ['Oke, lanjut lagi ya. Ayo komen!'],
  autoStart: ['Bentar ya, istirahat sebentar. Komen tetap masuk antrian kok.'],
  autoEnd: ['Oke, lanjut lagi! Ayo komen.'],
};
const DEFAULT_GIFT_LINES = {
  rose: ['Makasih mawarnya kak {name}!'],
  love: ['Makasih love-nya kak {name}!'],
  joget: ['Wih makasih kak {name}! Joget dulu ah.'],
  party: ['Kak {name} sultan! Ayo semua joget!'],
};
const DEFAULT_EVENT = {
  title: 'Event Spesial',
  start: ['Event spesial dimulai! Semua disetujui selama {sec} detik.'],
  end: ['Event selesai. Kembali normal.'],
};

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
