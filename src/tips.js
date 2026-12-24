import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';

// Bank tips: saran yang pernah dikasih AI disimpan per skenario (data/tips.json),
// lalu tips yang mirip topiknya disodorkan lagi ke AI biar jawabannya makin matang & konsisten.
const FILE = path.join(ROOT, 'data', 'tips.json');
const MAX_PER_SCENARIO = 400;
const STOP = new Set('yang dan atau aku kamu gue gw lu lo saya mbah kak bang dong deh sih aja ini itu ada mau bisa gak ga nggak tidak udah sudah lagi juga buat untuk sama dari ke di nya kok kan ya yg tapi kalo kalau jadi biar banget apa gimana kenapa beli pesan minta tolong mang bang bg kakak bro sis satu dua tiga empat lima sekilo kilo bungkus dus pcs buah biji halo hai permisi terus'.split(' '));

export function keywords(text) {
  return [...new Set(String(text || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)))];
}

export function createTipBank(file = FILE) {
  let bank = {};
  try { bank = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { bank = {}; }
  let timer = null;
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(bank, null, 1));
      } catch (err) { console.warn(`[tips] gagal simpan: ${err.message}`); }
    }, 1500);
  };

  const overlap = (a, b) => {
    if (!a.length || !b.length) return 0;
    const B = new Set(b);
    return a.filter((w) => B.has(w)).length / Math.min(a.length, b.length);
  };

  // Simpan tip baru. Kalau mirip yang sudah ada, cukup tambah hitungan + gabung kata kuncinya.
  function add(scenarioId, tip, context = '') {
    // tips cukup singkat: maksimal 6 kata
    tip = String(tip || '').replace(/\s+/g, ' ').trim().split(' ').slice(0, 6).join(' ').replace(/[,;:.\-]+$/, '').slice(0, 140);
    if (tip.length < 8) return null;
    const list = (bank[scenarioId] ||= []);
    const tipKeys = keywords(tip);
    const keys = [...new Set([...keywords(context), ...tipKeys])].slice(0, 16);
    const same = list.find((t) => overlap(keywords(t.tip), tipKeys) >= 0.7);
    if (same) {
      same.uses += 1;
      same.keys = [...new Set([...same.keys, ...keys])].slice(0, 24);
      same.at = Date.now();
      save();
      return { ...same, fresh: false };
    }
    const item = { tip, keys, uses: 1, at: Date.now() };
    list.push(item);
    if (list.length > MAX_PER_SCENARIO) {
      list.sort((a, b) => b.uses - a.uses || b.at - a.at);
      list.length = MAX_PER_SCENARIO;
    }
    save();
    return { ...item, fresh: true };
  }

  // Tips paling nyambung sama komen (kata kunci yang sama), maksimal n.
  function relevant(scenarioId, text, n = 3) {
    const q = keywords(text);
    if (!q.length) return [];
    return (bank[scenarioId] || [])
      .map((t) => ({ t, score: q.filter((w) => t.keys.includes(w)).length + Math.min(t.uses, 5) * 0.1 }))
      .filter((x) => x.score >= 1)
      .sort((a, b) => b.score - a.score)
      .slice(0, n)
      .map((x) => x.t.tip);
  }

  const list = (scenarioId) => [...(bank[scenarioId] || [])].sort((a, b) => b.uses - a.uses || b.at - a.at);

  return { add, relevant, list };
}
