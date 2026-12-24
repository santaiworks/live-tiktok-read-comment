import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Lampion semangat (scene.gimmicks.semangat.lantern). Engine dijalankan di proses terpisah.
if (!process.argv.includes('--fixture')) {
  test('Ucapan semangat dibedakan dari curhat', async () => {
    const { isSupport } = await import('../src/gimmicks.js');
    for (const t of ['semangat', 'semangat kak!', 'peluk jauh kak', 'gapapa kak, kamu hebat', 'nggak apa apa kak, sabar ya', 'jangan nyerah ya', '❤❤'])
      assert.equal(isSupport(t), true, t);
    for (const t of ['aku udah nggak kuat', 'udah ga kuat lagi', 'butuh semangat om', 'pengen dipeluk', 'gimana cara biar kuat', 'kurang sabar apa lagi', 'hilang semangat kerja', 'halo om'])
      assert.equal(isSupport(t), false, t);
  });
  test('Lampion: satu per orang, curhat dan krisis tetap lewat jalurnya sendiri', () => {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--fixture'], { encoding: 'utf8', timeout: 15000 });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });
} else {
  fs.writeFileSync = () => {};
  const { createEngine } = await import('../src/engine.js');
  globalThis.setInterval = () => 0;
  const events = [];
  const engine = createEngine({
    scenarioId: 'curhat', hasOverlay: () => true,
    ai: { enabled: () => false, reply: async () => null, yap: async () => null },
    tts: { say: () => new Promise(() => {}) }, // tamu pertama ditahan di kursi
    broadcast: (m) => events.push(m),
  });
  engine.setLive(true);
  const chat = (id, name, text) => engine.onChat({ user: { id, name }, text });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const lanterns = () => events.filter((e) => e.type === 'lantern').map((e) => e.name);
  chat('a', 'Ayu', '!curhat capek lembur terus');
  await wait(50);
  const queued = () => engine.snapshot().queueSize;
  const before = queued();

  chat('b', 'Budi', 'semangat kak');
  chat('b', 'Budi', 'semangat lagi kak');
  chat('c', 'Cici', 'peluk jauh kak');
  chat('a', 'Ayu', 'semangat'); // tamunya sendiri
  assert.deepEqual(lanterns(), ['Budi', 'Cici']);
  assert.ok(!JSON.stringify(events.filter((e) => e.type === 'lantern')).includes('peluk'), 'isi komen tidak dikirim');
  assert.equal(events.find((e) => e.type === 'lantern').ticket, engine.snapshot().current.entry.ticket);
  assert.equal(queued(), before, 'ucapan semangat tidak jadi tiket');

  chat('d', 'Dodi', 'aku udah nggak kuat sama kerjaan ini');
  chat('e', 'Eka', 'peluk aku, aku pengen bunuh diri');
  assert.equal(lanterns().length, 2);
  assert.equal(queued(), before + 2, 'curhat dan krisis tetap dilayani');
  await wait(400);
  const g = events.filter((e) => e.type === 'gimmick').at(-1).g;
  assert.deepEqual([g.lantern, g.to, g.n], [true, 'Ayu', 2]);
  process.exit(0);
}
