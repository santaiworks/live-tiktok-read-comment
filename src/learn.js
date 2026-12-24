import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';

// Belajar sendiri dari reaksi penonton.
// Tiap kalimat NPC (jawaban & cerita) diberi skor: seberapa rame penonton (komen, like, follow, share, gift)
// selama beberapa detik sesudahnya, dibanding keramaian rata-rata saat itu (biar adil pas live rame vs sepi).
// Kalimat paling "nendang" disimpan per skenario jadi contoh gaya buat AI, topik cerita yang disukai lebih sering dibawain.
const FILE = path.join(ROOT, 'data', 'learned.json');
const WEIGHT = { chat: 2, like: 0.2, follow: 10, share: 15, diamond: 3, join: 0.5 };
const WINDOW_MS = 25_000; // jendela reaksi sesudah kalimat mulai dibacakan
const MIN_MS = 8_000; // kalimat berikutnya keburu mulai sebelum ini: jendela kependekan, dibuang
const MAX_LINES = 40; // kalimat terbaik yang disimpan per skenario per jenis

export function createLearner({ log = () => {}, file = FILE } = {}) {
  let data = {};
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
    // sesi baru: skor lama sedikit dipudarkan biar selera penonton terbaru lebih menang
    for (const sc of Object.values(data)) for (const l of [...(sc.reply || []), ...(sc.yap || [])]) l.score = +(l.score * 0.95).toFixed(3);
  } catch {
    data = {};
  }

  // ---- keramaian: titik reaksi dengan waktu, plus rata-rata per detik (EMA per 30 detik) ----
  const events = []; // [at, points]
  let bucketStart = Date.now();
  let bucketPts = 0;
  let baseline = null; // poin per detik rata-rata

  function note(kind, amount = 1) {
    const pts = (WEIGHT[kind] || 0) * Math.min(amount, kind === 'like' ? 300 : 1000);
    if (!pts) return;
    const now = Date.now();
    events.push([now, pts]);
    while (events.length && now - events[0][0] > 120_000) events.shift();
    rollBucket(now);
    bucketPts += pts;
  }

  function rollBucket(now) {
    while (now - bucketStart >= 30_000) {
      const rate = bucketPts / 30;
      baseline = baseline == null ? rate : baseline * 0.85 + rate * 0.15;
      bucketPts = 0;
      bucketStart += 30_000;
    }
  }

  function pointsBetween(a, b) {
    let sum = 0;
    for (const [at, p] of events) if (at >= a && at < b) sum += p;
    return sum;
  }

  // ---- jendela pengamatan per kalimat ----
  let open = null; // { sid, kind, text, topic, at, timer }

  function watch(sid, kind, text, extra = {}) {
    const now = Date.now();
    if (open) close(now);
    if (!text || text.length < 15) return;
    open = { sid, kind, text: String(text).slice(0, 240), topic: extra.topic || null, at: now };
    open.timer = setTimeout(() => close(Date.now()), WINDOW_MS);
  }

  function close(now) {
    const o = open;
    open = null;
    if (!o) return;
    clearTimeout(o.timer);
    const span = Math.min(now, o.at + WINDOW_MS) - o.at;
    if (span < MIN_MS) return;
    rollBucket(now);
    const pts = pointsBetween(o.at, o.at + span);
    const rate = pts / (span / 1000);
    const base = baseline ?? rate;
    const k = 0.15; // peredam biar live sepi (0 vs 0.01) nggak bikin skor ngaco
    const score = +((rate + k) / (base + k)).toFixed(3);
    record(o, score, pts);
  }

  function record(o, score, pts) {
    const sc = (data[o.sid] ||= { reply: [], yap: [], topics: {} });
    if (o.kind === 'yap' && o.topic) {
      const t = (sc.topics[o.topic] ||= { n: 0, avg: 1 });
      t.n++;
      t.avg = +(t.avg + (score - t.avg) / Math.min(t.n, 20)).toFixed(3);
    }
    const list = sc[o.kind] || (sc[o.kind] = []);
    // cuma kalimat yang jelas bikin rame yang layak jadi contoh
    if (score >= 1.5 && pts > 0) {
      list.push({ text: o.text, score, at: Date.now() });
      list.sort((a, b) => b.score - a.score);
      list.length = Math.min(list.length, MAX_LINES);
      if (score >= 2) log(`📈 belajar: penonton rame ${score}x pas "${o.text.slice(0, 70)}${o.text.length > 70 ? '…' : ''}"`);
    }
    save();
  }

  // contoh gaya yang terbukti bikin rame (acak dari yang terbaik, biar nggak itu-itu terus)
  function examples(sid, kind, n = 2) {
    const list = data[sid]?.[kind] || [];
    const top = list.slice(0, 10);
    return top.sort(() => Math.random() - 0.5).slice(0, n).map((l) => l.text);
  }

  // pilih topik cerita: kebanyakan yang paling disukai, sesekali acak biar tetap nyobain yang lain
  function pickTopic(sid, candidates) {
    if (!candidates.length) return null;
    const stats = data[sid]?.topics || {};
    if (Math.random() < 0.3) return candidates[Math.floor(Math.random() * candidates.length)];
    const weight = (t) => (stats[t] ? Math.max(0.2, stats[t].avg) : 1.2); // topik belum dicoba diberi kesempatan
    const total = candidates.reduce((s, t) => s + weight(t), 0);
    let r = Math.random() * total;
    for (const t of candidates) if ((r -= weight(t)) <= 0) return t;
    return candidates[candidates.length - 1];
  }

  function summary(sid) {
    const sc = data[sid];
    if (!sc) return null;
    const topics = Object.entries(sc.topics || {}).filter(([, v]) => v.n >= 2).sort((a, b) => b[1].avg - a[1].avg);
    return { bestReplies: sc.reply.slice(0, 5), bestYaps: sc.yap.slice(0, 3), topTopics: topics.slice(0, 5), weakTopics: topics.slice(-3) };
  }

  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(data, null, 1));
      } catch (err) {
        log(`📈 gagal simpan hasil belajar: ${err.message}`);
      }
    }, 2000);
  }

  return { note, watch, examples, pickTopic, summary };
}
