import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';

// Buku catatan per skenario (data/ledger.json): apa yang AI "catat" soal tiap penonton lewat tag
// (mis. KHODAM: kucing oren, UTANG: 5000). Disimpan antar live, jadi NPC bisa ingat penonton lama.
// - last  : nilai tag terakhir per penonton (khodam kemarin)
// - sum   : jumlah tag angka per penonton (total utang)
// - recent: nilai tag terakhir dari siapa pun (biar AI nggak ngulang khodam yang sama)
const FILE = path.join(ROOT, 'data', 'ledger.json');
const MAX_USERS = 3000; // per skenario, yang paling lama nggak muncul dibuang
const MAX_RECENT = 30;

export function createLedger(file = FILE) {
  let data = {};
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { data = {}; }
  let timer = null;
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(data));
      } catch (err) { console.warn(`[ledger] gagal simpan: ${err.message}`); }
    }, 1500);
  };
  const book = (sid) => (data[sid] ||= { users: {}, recent: {} });

  function get(sid, uid) {
    return data[sid]?.users[uid] || null;
  }

  // tags = { khodam: 'kucing oren', utang: '5000' }, sumKeys = tag yang dijumlahkan (angka)
  function record(sid, uid, name, tags, sumKeys = []) {
    const b = book(sid);
    const rec = b.users[uid] || { name, last: {}, sum: {} };
    rec.name = name;
    rec.t = Date.now();
    for (const [k, v] of Object.entries(tags)) {
      if (sumKeys.includes(k)) {
        const n = toNumber(v);
        if (n > 0) rec.sum[k] = (rec.sum[k] || 0) + n;
        continue;
      }
      rec.last[k] = v;
      const list = (b.recent[k] ||= []);
      list.push(v);
      if (list.length > MAX_RECENT) list.shift();
    }
    delete b.users[uid]; // urutan objek = urutan terakhir muncul
    b.users[uid] = rec;
    const ids = Object.keys(b.users);
    if (ids.length > MAX_USERS) delete b.users[ids[0]];
    save();
    return rec;
  }

  const recent = (sid, key, n = 12) => (data[sid]?.recent[key] || []).slice(-n);

  // penonton dengan jumlah terbesar (mis. pengutang terbanyak)
  function top(sid, key, n = 3) {
    return Object.values(data[sid]?.users || {})
      .filter((u) => u.sum?.[key] > 0)
      .sort((a, b) => b.sum[key] - a.sum[key])
      .slice(0, n)
      .map((u) => ({ name: u.name, value: u.sum[key] }));
  }

  return { get, record, recent, top };
}

// "5.000", "Rp5000", "5rb", "2 juta" -> angka. Nggak dikenali = 0.
export function toNumber(v) {
  const s = String(v ?? '').toLowerCase().replace(/rp\.?/g, '').trim();
  const m = s.match(/(\d+(?:[.,]\d+)*)\s*(rb|ribu|k|jt|juta)?/);
  if (!m) return 0;
  let n = Number(m[1].replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.'));
  if (m[2] === 'rb' || m[2] === 'ribu' || m[2] === 'k') n *= 1000;
  if (m[2] === 'jt' || m[2] === 'juta') n *= 1_000_000;
  return Number.isFinite(n) ? Math.round(n) : 0;
}
