import fs from 'node:fs';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { ROOT } from './config.js';

const OUT_DIR = path.join(ROOT, 'public', 'tts');
const KEEP_FILES = 30;

// TTS Edge gratis. Satu proses sintesis sekaligus supaya ringan.
export function createTTS(env = process.env) {
  const enabled = env.TTS_ENABLED !== 'false';
  const voice = env.TTS_VOICE || 'id-ID-GadisNeural';
  const clients = new Map(); // satu koneksi per suara (NPC & penonton), nggak bolak-balik reconnect
  let chain = Promise.resolve();
  let seq = 0;

  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const f of fs.readdirSync(OUT_DIR)) fs.rmSync(path.join(OUT_DIR, f), { force: true });

  // Suara bisa beda per skenario (npc.voice) dan buat penonton (rules.tts.viewerVoice).
  async function client(v) {
    if (clients.has(v)) return clients.get(v);
    // Kalimat normal selesai 1-2 detik; 7 detik tanpa data = koneksi macet, cepat coba ulang.
    const t = new MsEdgeTTS({ connectionTimeoutMs: 6000, synthesisTimeoutMs: 7000 });
    await t.setMetadata(v, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    clients.set(v, t);
    return t;
  }

  async function synth(text, v) {
    const id = ++seq;
    const file = path.join(OUT_DIR, `${id}.mp3`);
    const t = await client(v);
    const { audioStream } = t.toStream(escapeXml(text), { rate: env.TTS_RATE || '-12%' }); // sedikit diperlambat biar enak didengar
    await new Promise((resolve, reject) => {
      const out = fs.createWriteStream(file);
      audioStream.on('error', reject);
      out.on('error', reject);
      out.on('finish', resolve);
      audioStream.pipe(out);
    });
    cleanup(id);
    return `/tts/${id}.mp3`;
  }

  // Cadangan: Google Translate TTS (suara standar, tapi nggak bikin NPC diam).
  // Maks ~200 huruf per permintaan, jadi dipotong per kalimat lalu mp3-nya disambung.
  async function synthGoogle(text, v) {
    const parts = [];
    for (const sent of text.match(/[^.!?]+[.!?]*/g) || [text]) {
      let s = sent.trim();
      while (s.length > 190) { const cut = s.lastIndexOf(' ', 190) > 60 ? s.lastIndexOf(' ', 190) : 190; parts.push(s.slice(0, cut)); s = s.slice(cut).trim(); }
      if (s) parts.push(s);
    }
    const bufs = [];
    for (const q of parts) {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=id&q=${encodeURIComponent(q)}`;
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(6000) });
      if (!res.ok) throw new Error(`google tts ${res.status}`);
      bufs.push(Buffer.from(await res.arrayBuffer()));
    }
    const id = ++seq;
    const file = path.join(OUT_DIR, `${id}.mp3`);
    fs.writeFileSync(file, Buffer.concat(bufs));
    // Google cuma punya suara cewek: kalau suara NPC-nya cowok, nadanya diberatkan pakai ffmpeg
    // (TTS_FALLBACK_PITCH, default 0.72; makin kecil makin berat). Gagal = pakai suara aslinya.
    if (!/gadis|female|cewek/i.test(v)) await deepen(file, Number(env.TTS_FALLBACK_PITCH) || 0.72);
    cleanup(id);
    return `/tts/${id}.mp3`;
  }
  function deepen(file, f) {
    const tmp = `${file}.raw.mp3`;
    fs.renameSync(file, tmp);
    const filter = `asetrate=24000*${f},aresample=24000,atempo=${(1 / f).toFixed(3)},atempo=${Number(env.TTS_FALLBACK_TEMPO) || 0.95}`;
    return new Promise((resolve) => {
      execFile('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-af', filter, '-b:a', '48k', file], { timeout: 8000, windowsHide: true }, (err) => {
        if (err) { console.warn(`[tts] gagal memberatkan suara cadangan: ${err.message}`); fs.renameSync(tmp, file); }
        else fs.rmSync(tmp, { force: true });
        resolve();
      });
    });
  }
  let edgeDownUntil = 0; // Edge lagi bermasalah: langsung pakai cadangan sebentar, biar nggak nunggu gagal terus

  // Kembalikan URL mp3, atau null kalau TTS mati / gagal (overlay tetap tampil teks).
  function say(raw, voiceOverride) {
    const text = speakable(raw);
    if (!enabled || !text) return Promise.resolve(null);
    const v = (env.TTS_VOICE_LOCK === 'true' ? '' : voiceOverride) || voice;
    // Koneksi Edge kadang macet / ditutup server: buang koneksinya, jeda sebentar, coba lagi
    // dengan koneksi baru. Maksimal 3 percobaan, gagal semua = null (overlay tampil teks saja).
    const job = chain.then(async () => {
      if (Date.now() >= edgeDownUntil) {
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            return await synth(text, v);
          } catch (err) {
            clients.delete(v); // paksa reconnect suara ini
            console.warn(`[tts] Edge gagal (${err.message})${attempt < 2 ? ', coba ulang' : ''}`);
            if (attempt < 2) await new Promise((r) => setTimeout(r, 300));
          }
        }
        const wait = Number(env.TTS_EDGE_RETRY_SEC) || 20; // jeda sebelum Edge dicoba lagi
        edgeDownUntil = Date.now() + wait * 1000;
        console.warn(`[tts] Edge bermasalah, ${wait} detik ke depan pakai suara cadangan (Google)`);
      }
      try {
        return await synthGoogle(text, v);
      } catch (err) {
        console.warn(`[tts] cadangan juga gagal, dilewati: ${err.message}`);
        return null;
      }
    });
    chain = job;
    return job;
  }

  return { say, enabled, voice };
}

function cleanup(latest) {
  const old = latest - KEEP_FILES;
  if (old > 0) fs.rm(path.join(OUT_DIR, `${old}.mp3`), { force: true }, () => {});
}

function escapeXml(s) {
  return s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);
}

// Teks yang dibacakan: buang emoji, simbol hias, dan tanda baca berulang supaya TTS
// nggak bacain "face with hand over mouth". Teks di layar tetap apa adanya.
export function speakable(raw) {
  return String(raw || '')
    .normalize('NFKC')
    .replace(/[\p{Extended_Pictographic}\p{So}\p{Sk}\p{Cf}\p{Co}\p{Cn}\u{FE00}-\u{FE0F}\u{1F3FB}-\u{1F3FF}\u{20E3}]/gu, ' ')
    .replace(/([!?.,~*_^=+<>|\\/#@-])\1+/g, '$1') // "!!!!" -> "!", "~~~" -> "~"
    .replace(/[~*_^=+<>|\\/#@]/g, ' ')
    .replace(/\s+([.,!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
