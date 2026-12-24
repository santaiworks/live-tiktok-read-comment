import fs from 'node:fs';
import path from 'node:path';
import { BADWORDS_PATH, watchFile } from './config.js';

// Kata hasil belajar dari AI ditulis ke file terpisah supaya gampang direview / dihapus manual.
const LEARNED_TXT = path.join(path.dirname(BADWORDS_PATH), 'badwords-learned.txt');
const LEARNED_JSON = path.join(path.dirname(BADWORDS_PATH), 'learned.json');

let badwords = [];

function readList(file) {
  try {
    return fs
      .readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim().toLowerCase())
      .filter((l) => l && !l.startsWith('#'));
  } catch {
    return [];
  }
}
function load() {
  badwords = [...new Set([...readList(BADWORDS_PATH), ...readList(LEARNED_TXT)])];
}
if (!fs.existsSync(LEARNED_TXT)) {
  try { fs.writeFileSync(LEARNED_TXT, '# Kata yang dipelajari otomatis dari AI. Hapus barisnya kalau salah blok.\n'); } catch { /* read-only */ }
}
load();
watchFile(BADWORDS_PATH, load);
watchFile(LEARNED_TXT, load);

// ---------- belajar dari keputusan AI ----------
// Kata pemicu yang disebut AI baru jadi "kata terlarang" setelah muncul dari beberapa orang berbeda,
// dan nggak pernah muncul di komen yang AI anggap aman. Setelah itu disaring lokal, tanpa AI.
let memory = { words: [], candidates: {}, okWords: {} };
try { memory = { ...memory, ...JSON.parse(fs.readFileSync(LEARNED_JSON, 'utf8')) }; } catch { /* belum ada */ }
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { fs.writeFileSync(LEARNED_JSON, `${JSON.stringify(memory, null, 1)}\n`); } catch (err) { console.warn(`[moderasi] gagal simpan: ${err.message}`); }
  }, 1000);
}
function tokens(text) {
  return normalize(String(text)).split(/[^a-z]+/).filter(Boolean).map(squash);
}

// Kata soal uang nggak pernah dipelajari jadi kata terlarang: penonton minta duit ke Mbah itu candaan, dijawab lucu.
const NEVER_LEARN = new Set(['uang', 'duit', 'saldo', 'dana', 'cuan', 'transfer', 'gopay', 'ovo', 'shopeepay', 'rupiah', 'receh', 'gaji', 'thr', 'modal', 'utang', 'hutang', 'pinjam', 'kaya', 'miskin', 'bokek', 'rezeki']);

// Komen ditolak AI: catat kata pemicunya. Balikin daftar kata yang barusan resmi dipelajari.
export function learnReject(text, words = [], userId, label, { promoteAfterUsers = 2, maxOkSeen = 0 } = {}) {
  const inText = new Set(tokens(text));
  const learned = [];
  for (const w of words.flatMap(tokens)) {
    // kata harus beneran ada di komen (AI bisa ngarang), minimal 3 huruf, belum dikenal
    if (w.length < 3 || !inText.has(w) || NEVER_LEARN.has(w) || badwords.some((b) => squash(b) === w)) continue;
    if ((memory.okWords[w] || 0) > maxOkSeen) continue; // pernah muncul di komen aman: jangan diblok
    const c = memory.candidates[w] || { users: [], label };
    if (!c.users.includes(userId)) c.users.push(userId);
    c.users = c.users.slice(-10);
    memory.candidates[w] = c;
    if (c.users.length >= promoteAfterUsers) {
      delete memory.candidates[w];
      memory.words.push(w);
      badwords.push(w);
      fs.appendFileSync(LEARNED_TXT, `${w}\n`);
      learned.push(w);
    }
  }
  const keys = Object.keys(memory.candidates);
  if (keys.length > 500) delete memory.candidates[keys[0]];
  save();
  return learned;
}

// Komen dianggap aman oleh AI: kata-katanya jadi "kebal" biar nggak salah dipelajari.
export function learnOk(text) {
  for (const w of new Set(tokens(text))) {
    if (w.length < 3) continue;
    memory.okWords[w] = (memory.okWords[w] || 0) + 1;
    delete memory.candidates[w];
  }
  const keys = Object.keys(memory.okWords);
  if (keys.length > 3000) delete memory.okWords[keys[0]];
  save();
}

// Samakan variasi tulisan alay supaya filter nggak gampang diakali.
function normalize(text) {
  return text
    // huruf hias/fullwidth (ｓｌｏｔ, 𝓼𝓵𝓸𝓽) & aksen (slöt) -> huruf biasa
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[0]/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/[3]/g, 'e')
    .replace(/[4@]/g, 'a')
    .replace(/[5$]/g, 's')
    .replace(/[7]/g, 't')
    .replace(/[9]/g, 'g')
    .replace(/[8]/g, 'b')
    .replace(/(.)\1{2,}/g, '$1$1');
}

// Huruf pengganti yang sering dipakai buat ngakalin filter: "qontol" -> "kontol", "kontoll" -> "kontol".
function squash(text) {
  // "evve" -> "ewe" (vv dipakai sebagai w), lalu huruf dobel dirapatkan
  return text.replace(/q/g, 'k').replace(/vv/g, 'w').replace(/(.)\1+/g, '$1');
}

export function isToxic(text) {
  // "1" bisa dibaca i (k1mak) atau l (s1ot): cek dua-duanya
  return toxicIn(normalize(String(text))) || toxicIn(normalize(String(text).replace(/[1|]/g, 'l')));
}

function toxicIn(normalized) {
  const words = normalized.split(/[^a-z]+/).filter(Boolean);
  const squashed = words.map(squash);
  // Gabungan semua huruf, buat nangkep kata yang dipecah: "qont tol", "k o n t o l"
  const joined = squash(words.join(''));
  // Rangkaian huruf tunggal di tengah kalimat: "cuan dari s.l.o.t" -> "slot" (aman buat kata pendek)
  const runs = [];
  let run = '';
  for (const w of [...words, '']) {
    if (w.length === 1) run += w;
    else {
      if (run.length >= 3) runs.push(squash(run));
      run = '';
    }
  }
  // Gabungan per kata + posisi batas katanya: kata kasar dari gabungan cuma dihitung kalau
  // awal & akhirnya jatuh di batas kata ("kon tol" kena, "galon teh" -> ga|lonte|h nggak).
  const cat = squashed.join('');
  const bounds = new Set([0]);
  let pos = 0;
  for (const w of squashed) { pos += w.length; bounds.add(pos); }
  const joinedHit = (sw) => {
    for (let i = cat.indexOf(sw); i !== -1; i = cat.indexOf(sw, i + 1)) {
      if (bounds.has(i) && bounds.has(i + sw.length)) return true;
    }
    return false;
  };
  return badwords.some((w) => {
    const sw = squash(w);
    return words.includes(w) || squashed.includes(sw) || (sw.length >= 5 && joinedHit(sw)) || joined === sw || runs.includes(sw);
  });
}

// Bersihkan teks dari penonton sebelum dipakai di layar, TTS, atau AI.
export function cleanText(text, maxChars) {
  return String(text || '')
    .replace(/https?:\/\/\S+|www\.\S+/gi, '')
    .replace(/[<>{}`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxChars);
}
