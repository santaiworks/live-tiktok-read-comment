import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Isolasi timer, file watcher, dan penyimpanan engine di proses terpisah.
if (!process.argv.includes('--fixture')) {
  test('Pop-up komentar membawa posisi antrean dan hanya tampil setelah lolos moderasi', () => {
    const result = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--fixture'], { encoding: 'utf8', timeout: 10000 });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });
  test('Overlay tidak lagi memuat daftar antrean', () => {
    const html = fs.readFileSync(new URL('../public/overlay.html', import.meta.url), 'utf8');
    assert.doesNotMatch(html, /id="(queue|qcount|history)"|qcard|'ANTRI'/);
    assert.match(html, /id="comment"/);
  });
} else {
  fs.writeFileSync = () => {};
  const { createEngine } = await import('../src/engine.js');
  globalThis.setInterval = () => 0;
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const events = [];
  const pending = new Map(); // komen -> resolve hasil moderasi
  const engine = createEngine({
    scenarioId: 'curhat', hasOverlay: () => true,
    ai: { enabled: () => true, moderate: (text) => new Promise((r) => pending.set(text, r)), reply: async () => null, yap: async () => null },
    tts: { say: () => new Promise(() => {}) }, // giliran pertama ditahan supaya antrean tetap terisi
    broadcast: (m) => events.push(m),
  });
  engine.setLive(true);
  const popups = () => events.filter((e) => e.type === 'comment');
  const chat = (id, name, text) => engine.onChat({ user: { id, name }, text: `!curhat ${text}` });
  const verdict = async (part, res) => {
    const key = [...pending.keys()].find((k) => k.includes(part));
    assert.ok(key, `komen "${part}" harus dicek`);
    pending.get(key)(res);
    await flush();
  };

  chat('a', 'Ayu', 'capek lembur terus');
  chat('b', 'Budi', 'bingung mau resign');
  chat('c', 'Cici', 'pesan yang ditolak');
  chat('d', 'Dodi', 'kangen rumah');
  await flush();
  assert.equal(popups().length, 0, 'belum dicek, belum boleh tampil');

  await verdict('capek lembur', { ok: true });
  assert.deepEqual([popups()[0].name, popups()[0].position], ['Ayu', 0]);
  await verdict('kangen rumah', { ok: true });
  assert.deepEqual([popups()[1].text, popups()[1].position, popups()[1].total], ['kangen rumah', 3, 3]);
  await verdict('ditolak', { ok: false, label: 'kasar' });
  await verdict('bingung', { ok: true });
  assert.deepEqual([popups()[2].name, popups()[2].position, popups()[2].total], ['Budi', 1, 2]);
  assert.equal(popups().length, 3);

  // Pesan krisis tidak pernah ditayangkan.
  chat('e', 'Eka', 'aku pengen bunuh diri');
  await flush();
  assert.equal(popups().length, 3);
  assert.ok(!events.some((e) => JSON.stringify(e).includes('bunuh diri')));
  assert.ok(!events.some((e) => e.kind === 'join'));
  process.exit(0);
}
