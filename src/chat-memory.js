// Ingatan obrolan per penonton (per skenario): komen lanjutan dijawab nyambung kayak chat.
// Disimpan ke data/chat-memory.json, jadi nggak hilang walau server di-restart.
// Pengaturan dari rules.chat.memory = { turns, minutes }: turns = tanya-jawab terakhir yang diingat (0 = mati),
// minutes = lupa kalau orangnya diam lebih lama dari ini.
import fs from 'node:fs';
import path from 'node:path';

const MAX_VIEWERS = 1000;

export function createChatMemory({ file, cfg, now = () => Date.now(), saveDelayMs = 2000 }) {
  const map = new Map(); // "skenario:userId" -> [{ q, a, t }], urutan = terakhir ngobrol paling belakang
  let timer = null;

  const conf = () => ({ turns: 3, minutes: 10, ...(cfg?.() || {}) });
  const fresh = (list) => (list || []).filter((h) => now() - h.t < conf().minutes * 60_000);

  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const [k, list] of Object.entries(raw || {})) {
      const keep = fresh(Array.isArray(list) ? list : []).filter((h) => typeof h.q === 'string' && typeof h.a === 'string');
      if (keep.length) map.set(k, keep);
    }
  } catch {
    // belum ada / rusak: mulai kosong
  }

  function flush() {
    clearTimeout(timer);
    timer = null;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(Object.fromEntries(map)));
    } catch (err) {
      console.warn(`[memory] gagal simpan ingatan obrolan: ${err.message}`);
    }
  }
  function scheduleSave() {
    if (timer) return;
    timer = setTimeout(flush, saveDelayMs);
    timer.unref?.();
  }

  function recall(scenarioId, userId) {
    const c = conf();
    if (!c.turns) return [];
    const key = `${scenarioId}:${userId}`;
    const list = fresh(map.get(key));
    if (list.length) map.set(key, list);
    else map.delete(key);
    return list.slice(-c.turns);
  }

  function remember(scenarioId, userId, q, a) {
    const c = conf();
    if (!c.turns) return;
    const key = `${scenarioId}:${userId}`;
    const list = [...recall(scenarioId, userId), { q: String(q || ''), a: String(a || ''), t: now() }].slice(-c.turns);
    map.delete(key); // pindah ke paling belakang: yang paling lama nggak ngobrol dibuang duluan
    map.set(key, list);
    while (map.size > MAX_VIEWERS) map.delete(map.keys().next().value);
    scheduleSave();
  }

  return { recall, remember, flush, size: () => map.size };
}
