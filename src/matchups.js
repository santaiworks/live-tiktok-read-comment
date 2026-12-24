// Daftar pertandingan battle yang diisi dari admin: satu baris = satu pertandingan, contoh "MU vs Arsenal".
// Warna opsional: "Persib #1565C0 vs Persija #E53935". Kata kunci komen dibikin otomatis dari nama tim.
// (sengaja nggak import moderation.js: modul itu pasang watcher file, bikin proses tes nggak bisa selesai)
const clean = (t) => String(t || '').replace(/https?:\/\/\S+|www\.\S+/gi, '').replace(/[<>{}`"\\]/g, '');

const PALETTE_A = ['#DA291C', '#F28C28', '#E91E63', '#8E24AA', '#C62828'];
const PALETTE_B = ['#1E4FA8', '#2E7D32', '#00897B', '#3949AB', '#0277BD'];
// kata yang terlalu umum di obrolan / dipakai banyak tim: nggak dijadiin kata kunci
const STOP = new Set(['real', 'fc', 'tim', 'team', 'club', 'the', 'united', 'city', 'de', 'vs', 'dan', 'and']);
const MAX = 20;

function side(raw, idx, letter, num, prevColor, palette) {
  const hex = raw.match(/#[0-9a-f]{6}\b/i)?.[0];
  const name = clean(raw.replace(/#[0-9a-f]{6}\b/gi, '')).replace(/\s+/g, ' ').trim().slice(0, 20).trim();
  if (!name) return null;
  const words = name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2 && !STOP.has(w));
  return {
    name,
    color: hex ? hex.toUpperCase() : prevColor(name) || palette[idx % palette.length],
    keys: [letter, num, ...new Set(words)],
  };
}

export function parseMatchups(text, prev = []) {
  const known = new Map();
  for (const m of prev || []) for (const s of [m?.a, m?.b]) if (s?.name && s.color) known.set(s.name.toLowerCase(), s.color);
  const prevColor = (name) => known.get(name.toLowerCase());
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const parts = line.trim().split(/\s+vs\.?\s+/i);
    if (parts.length !== 2) continue;
    const i = out.length;
    const a = side(parts[0], i, 'a', '1', prevColor, PALETTE_A);
    const b = side(parts[1], i, 'b', '2', prevColor, PALETTE_B);
    if (!a || !b || a.name.toLowerCase() === b.name.toLowerCase()) continue;
    out.push({ a, b });
    if (out.length >= MAX) break;
  }
  return out;
}

export const formatMatchups = (list) => (list || []).map((m) => `${m.a.name} vs ${m.b.name}`).join('\n');
