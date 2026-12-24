import fs from 'node:fs';
import path from 'node:path';
import { ROOT, fill, pick } from './config.js';

// Gimmick biar live rame. Aktif kalau skenario punya "scene.gimmicks" (sekarang: curhat).
// - poll     : "Tim mana?" ketik 1 / 2, hasil dibacakan
// - kata     : satu kata soal hari ini, kata terbanyak dibacakan
// - semangat : abis satu curhat, penonton kirim semangat buat orang itu, satu dibacakan
// - absen    : komen "hadir" dicatat per hari, yang hadir beruntun disapa spesial
// Teks penonton yang dibacakan / ditampilkan selalu lewat check() (saringan lokal + AI) dulu.

const DATA_DIR = path.join(ROOT, 'data');
const ABSEN_PATH = path.join(DATA_DIR, 'absen.json');

const SEMANGAT_RE = /(semangat|smangat|smngt|smgt|peluk|kuat|hebat|sabar|kamu bisa|bisa kok|pasti bisa|ga ?apa|gapapa|nggak apa|ngga apa|gak apa|gpp|berharga|bangga|proud|love|🫂|❤|💪|🤗|🫶|♥)/i;
// Lampion: hanya ucapan yang jelas ditujukan ke orang lain. Curhat yang kebetulan memuat kata "kuat" / "sabar"
// ("aku udah nggak kuat", "butuh semangat") harus tetap jadi tiket.
const SELF_RE = /\b(aku|ak|saya|sy|gue|gw|gua|ku)\b/i;
const NEED_RE = /\b(ng?gak?|ngga|gak?|tdk|tidak|belum|kurang|butuh|minta|pengen|pengin|pingin|mau|ingin|hilang|kehilangan|gimana|gmn|kenapa|knp|cara|capek|cape)\b|\?/i;
const FINE_RE = /\b(ng?gak?|ngga|gak?|tidak)\s*(apa\s*-?\s*apa|apa2|papa)\b|\bgapapa\b/gi;
export function isSupport(text) {
  const t = String(text || '');
  return t.length <= 80 && (SEMANGAT_RE.test(t) || /\b(jangan|jgn)\s+(nyerah|menyerah|sedih)\b/i.test(t)) && !SELF_RE.test(t) && !NEED_RE.test(t.replace(FINE_RE, ' '));
}
const HADIR_RE = /^\s*(hadi+r+|absen|absen hadir|hadir om|hadir kak|hadir bang)\b/i;
const VOTE_RE = /^\s*(?:tim\s*|pilih\s*|no\.?\s*)?([12])(?:\s|$|[!.,🙋👍])/i;

const DEFAULTS = {
  everySec: 240, // jeda antar ronde polling / satu kata
  rotation: ['poll', 'kata'],
  poll: {
    windowSec: 25,
    intro: ['Polling dulu! {q} Ketik 1 kalau {a}, ketik 2 kalau {b}.'],
    result: ['Hasilnya, {pct} persen pilih {winner}. Termasuk kak {name}. {comment}'],
    tie: ['Seri! {a} sama {b} sama banyaknya. Kalian kompak.'],
    list: [],
  },
  kata: {
    windowSec: 30,
    intro: ['Satu kata buat hari kalian hari ini apa? Komen satu kata aja ya.'],
    result: ['Kata paling banyak hari ini: {word}. {extra}'],
    extra: ['Kalau kamu salah satunya, peluk jauh dari sini.'],
  },
  semangat: {
    enabled: false, // dimatikan: skenario yang mau pakai tulis "semangat": { "enabled": true }
    windowSec: 15,
    result: ['Ada {count} titipan semangat buat kak {to}. Salah satunya dari kak {from}: {text}'],
    resultQuiet: ['Ada {count} orang yang kirim semangat buat kak {to}. Kamu nggak sendirian ya.'],
  },
  absen: {
    minStreak: 2,
    lines: ['Kak {name} hadir lagi, udah {days} hari berturut-turut. Makasih ya udah nemenin.'],
  },
};

export function createGimmicks({ getScenario, broadcast, toast, log, check, isToxic, isSmallTalk, isCrisis = () => false, firstName }) {
  let round = null; // ronde yang lagi buka
  let shown = null; // hasil yang masih nongol di overlay
  let shownTimer = 0;
  let closing = false;
  let lastRound = Date.now();
  let rotIdx = 0;
  let pollBag = [];
  const speech = []; // { text, who } nunggu dibacakan engine
  let pushTimer = 0;

  const absen = loadAbsen();
  let absenTimer = 0;

  function cfg() {
    const g = getScenario().scene?.gimmicks;
    if (!g || g.enabled === false) return null;
    const merge = (k) => ({ ...DEFAULTS[k], ...(g[k] || {}) });
    return { ...DEFAULTS, ...g, poll: merge('poll'), kata: merge('kata'), semangat: merge('semangat'), absen: merge('absen') };
  }
  const on = (c, k) => c && c[k]?.enabled !== false;

  function say(text, who) {
    if (text) speech.push({ text: text.replace(/\s+/g, ' ').trim(), who });
  }

  // ---------- komen penonton ----------
  // true = komen ini dipakai gimmick (jangan dijadikan tiket)
  function onChat(user, raw) {
    const c = cfg();
    if (!c) return false;
    const text = String(raw || '').trim();
    if (isCrisis(text)) return false; // selalu ditangani jalur krisis

    if (round?.kind === 'poll') {
      const m = text.match(VOTE_RE) || (/^[12]$/.test(text) ? [text, text] : null);
      if (m) {
        if (!round.votes.has(user.id)) {
          round.votes.set(user.id, { n: Number(m[1]), name: user.name });
          push();
        }
        return true;
      }
    }

    if (round?.kind === 'kata') {
      const word = oneWord(text);
      // "halo" / "wkwk" bukan jawaban: biar dibales sapaan seperti biasa
      if (word && !isSmallTalk(word)) {
        if (!round.voted.has(user.id) && !isToxic(word)) {
          round.voted.add(user.id);
          const w = round.words.get(word) || { n: 0 };
          w.n++;
          round.words.set(word, w);
          push();
        }
        return true;
      }
    }

    if (round?.lantern) {
      if (user.id === round.toId || !isSupport(text)) return false;
      if (!round.from.has(user.id) && !isToxic(text)) {
        round.from.add(user.id);
        const name = firstName(user.name);
        broadcast({ type: 'lantern', ticket: round.ticket, name: name && !isToxic(name) ? name : 'Teman' });
        push();
      }
      return true;
    }

    if (round?.kind === 'semangat' && user.id !== round.toId && SEMANGAT_RE.test(text) && text.length <= 100) {
      if (!round.from.has(user.id) && !isToxic(text)) {
        round.from.add(user.id);
        const readable = text.replace(/[^\p{L}\p{N}\s.,!?'-]/gu, ' ').replace(/\s+/g, ' ').trim();
        round.msgs.push({ name: user.name, text: readable.length >= 4 ? readable : '' });
        push();
      }
      return true;
    }

    if (on(c, 'absen') && HADIR_RE.test(text) && text.split(/\s+/).length <= 4) return markHadir(user, c.absen);
    return false;
  }

  // satu kata huruf doang: "capekkk" -> "capek"
  function oneWord(text) {
    const t = text.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
    if (!t || /\s/.test(t) || !/^\p{L}+$/u.test(t)) return null;
    const w = t.replace(/(.)\1{2,}/g, '$1');
    return w.length >= 3 && w.length <= 15 ? w : null;
  }

  // ---------- ronde polling / satu kata ----------

  // Dipanggil engine tiap tick (pas loket kosong). true = ronde baru dibuka.
  function maybeStart(now = Date.now()) {
    const c = cfg();
    if (!c || round || closing || now - lastRound < c.everySec * 1000) return false;
    const kinds = (c.rotation || []).filter((k) => (k === 'poll' || k === 'kata') && on(c, k));
    if (!kinds.length) return false;
    return start(kinds[rotIdx++ % kinds.length], c);
  }

  function start(kind, c = cfg()) {
    if (!c || round || closing) return false;
    if (kind === 'poll') {
      const list = (c.poll.list || []).filter((p) => p?.q && p?.a && p?.b);
      if (!list.length) return false;
      if (!pollBag.length) pollBag = [...list].sort(() => Math.random() - 0.5);
      const p = pollBag.pop();
      round = { kind, q: p.q, a: p.a, b: p.b, comment: p.comment || {}, votes: new Map(), until: Date.now() + c.poll.windowSec * 1000 };
      say(fill(pick(c.poll.intro), p));
    } else if (kind === 'kata') {
      round = { kind, words: new Map(), voted: new Set(), until: Date.now() + c.kata.windowSec * 1000 };
      say(pick(c.kata.intro));
    } else return false;
    clearShown();
    log(`🎲 gimmick ${kind} dibuka`);
    push();
    return true;
  }

  // Abis satu curhat selesai: buka 15 detik buat kirim semangat ke orang itu.
  function afterServe({ id, name }) {
    const c = cfg();
    if (!on(c, 'semangat') || c.semangat.lantern || round || closing || !id || !name) return;
    round = { kind: 'semangat', toId: id, to: name, msgs: [], from: new Set(), until: Date.now() + c.semangat.windowSec * 1000 };
    clearShown();
    toast('info', `💌 Kirim semangat buat ${name}: komen "semangat ..." (${c.semangat.windowSec} detik)`);
    push();
  }

  // Lampion (semangat.lantern): dibuka sejak ceritanya tampil, ditutup engine setelah kartunya selesai.
  // Yang tampil cuma nama pengirim, isi komennya tidak ditayangkan.
  function openLantern({ id, name, ticket }) {
    const c = cfg();
    if (!on(c, 'semangat') || !c.semangat.lantern || round || closing || !id || !name) return;
    round = { kind: 'semangat', lantern: true, ticket, toId: id, to: name, msgs: [], from: new Set(), until: Date.now() + 90_000 };
    clearShown();
    push();
  }
  function closeLantern(ticket) {
    if (!round?.lantern || round.ticket !== ticket) return;
    round = null;
    push();
  }

  setInterval(() => {
    if (round && !closing && Date.now() >= round.until) close().catch((err) => log(`gimmick error: ${err.message}`));
  }, 1000);

  async function close() {
    closing = true;
    const r = round;
    const c = cfg();
    try {
      if (!c) return;
      if (r.kind === 'poll') await closePoll(r, c.poll);
      else if (r.kind === 'kata') await closeKata(r, c.kata);
      else if (r.kind === 'semangat') await closeSemangat(r, c.semangat);
    } finally {
      round = null;
      closing = false;
      if (r.kind !== 'semangat') lastRound = Date.now();
      push();
    }
  }

  async function closePoll(r, pc) {
    const v = [0, 0];
    for (const x of r.votes.values()) v[x.n - 1]++;
    const total = v[0] + v[1];
    show({ kind: 'poll', q: r.q, a: r.a, b: r.b, v, done: true });
    if (!total) return toast('info', 'Polling sepi, nanti kita coba lagi');
    if (v[0] === v[1]) return say(fill(pick(pc.tie), r));
    const win = v[0] > v[1] ? 1 : 2;
    const winner = win === 1 ? r.a : r.b;
    const voters = [...r.votes.values()].filter((x) => x.n === win);
    say(fill(pick(pc.result), {
      ...r,
      winner,
      pct: Math.round((v[win - 1] / total) * 100),
      name: firstName(pick(voters).name),
      comment: (win === 1 ? r.comment.a : r.comment.b) || '',
    }));
  }

  async function closeKata(r, kc) {
    const ranked = [...r.words.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 5);
    const top = [];
    for (const [w, x] of ranked) {
      if (top.length >= 3) break;
      if (await check(w)) top.push({ w, n: x.n });
    }
    if (!top.length) return toast('info', 'Belum ada yang ikut satu kata, nanti lagi ya');
    show({ kind: 'kata', top, done: true });
    say(fill(pick(kc.result), { word: top[0].w, count: top[0].n, extra: pick(kc.extra) || '' }));
  }

  async function closeSemangat(r, sc) {
    if (r.lantern || !r.msgs.length) return;
    const readable = r.msgs.filter((m) => m.text).sort(() => Math.random() - 0.5);
    for (const m of readable.slice(0, 3)) {
      if (await check(m.text)) {
        return say(fill(pick(sc.result), { count: r.msgs.length, to: r.to, from: firstName(m.name), text: m.text.slice(0, 80) }));
      }
    }
    say(fill(pick(sc.resultQuiet), { count: r.msgs.length, to: r.to }));
  }

  // hasil nongol sebentar di overlay
  function show(view) {
    shown = view;
    clearTimeout(shownTimer);
    shownTimer = setTimeout(() => { shown = null; push(); }, 10_000);
  }
  function clearShown() {
    shown = null;
    clearTimeout(shownTimer);
  }

  // ---------- absen hadir ----------

  function markHadir(user, ac) {
    const today = day(0);
    const rec = absen[user.id] || { streak: 0 };
    if (rec.last !== today) {
      rec.streak = rec.last === day(-1) ? rec.streak + 1 : 1;
      rec.last = today;
      rec.best = Math.max(rec.best || 0, rec.streak);
    }
    rec.name = user.name;
    absen[user.id] = rec;
    saveAbsen();
    if (rec.streak < ac.minStreak || rec.said === today) return false; // sapaan biasa aja
    rec.said = today;
    const name = firstName(user.name);
    say(fill(pick(ac.lines), { name, days: rec.streak }), { name, kind: 'join' });
    log(`📅 ${user.name} hadir ${rec.streak} hari beruntun`);
    return true;
  }

  function day(offset) {
    return new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv-SE'); // YYYY-MM-DD lokal
  }

  function loadAbsen() {
    try {
      const data = JSON.parse(fs.readFileSync(ABSEN_PATH, 'utf8'));
      const cutoff = new Date(Date.now() - 60 * 86_400_000).toLocaleDateString('sv-SE');
      for (const [id, r] of Object.entries(data)) if (!r?.last || r.last < cutoff) delete data[id];
      return data;
    } catch {
      return {};
    }
  }

  function saveAbsen() {
    clearTimeout(absenTimer);
    absenTimer = setTimeout(() => {
      fs.mkdir(DATA_DIR, { recursive: true }, () => {
        fs.writeFile(ABSEN_PATH, JSON.stringify(absen), (err) => err && log(`gagal simpan absen: ${err.message}`));
      });
    }, 2000);
  }

  // ---------- ke overlay ----------

  function view() {
    const left = round ? Math.max(0, Math.ceil((round.until - Date.now()) / 1000)) : 0;
    if (round?.kind === 'poll') {
      const v = [0, 0];
      for (const x of round.votes.values()) v[x.n - 1]++;
      return { kind: 'poll', q: round.q, a: round.a, b: round.b, v, left };
    }
    if (round?.kind === 'kata') return { kind: 'kata', n: round.voted.size, left };
    if (round?.lantern) return { kind: 'semangat', lantern: true, to: round.to, n: round.from.size, left };
    if (round?.kind === 'semangat') return { kind: 'semangat', to: round.to, n: round.msgs.length, left };
    return shown;
  }

  function push() {
    if (pushTimer) return;
    pushTimer = setTimeout(() => {
      pushTimer = 0;
      broadcast({ type: 'gimmick', g: view() });
    }, 250);
  }

  function reset() {
    round = null;
    speech.length = 0;
    pollBag = [];
    clearShown();
    lastRound = Date.now();
    push();
  }

  return {
    onChat,
    maybeStart,
    start,
    afterServe,
    openLantern,
    closeLantern,
    takeSpeech: () => speech.shift(),
    // ronde polling / satu kata lagi buka: NPC & obrolan sepi ditahan dulu
    active: () => Boolean(round && round.kind !== 'semangat'),
    view,
    reset,
  };
}
