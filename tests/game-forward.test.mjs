// Engine mode game meneruskan komen, like, gift (dengan uid & nama) ke halaman game.
// Jalanin: node --test tests/game-forward.test.mjs  (pakai server sungguhan di port 3091, AI mati)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// server tes nyimpan pilihan skenario ke file sementara, BUKAN config/settings.json (server live bisa lagi jalan)
const SETTINGS = path.join(os.tmpdir(), `live-engine-test-settings-${process.pid}.json`);
const PORT = 3091;
let server;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(role) {
  for (let i = 0; i < 40; i++) {
    try {
      const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?role=${role}`);
      await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
      return ws;
    } catch { await sleep(250); }
  }
  throw new Error('server nggak nyala');
}

before(async () => {
  fs.writeFileSync(SETTINGS, '{}\n');
  server = spawn(process.execPath, ['src/server.js'], {
    cwd: ROOT,
    env: { ...process.env, SETTINGS_PATH: SETTINGS, PORT: String(PORT), AI_API_KEY: '', AI_FALLBACK_API_KEY: '', AI_BASE_URL: 'http://127.0.0.1:9/v1' },
    stdio: 'ignore',
  });
});

after(async () => {
  server?.kill();
  await sleep(300);
  fs.rmSync(SETTINGS, { force: true });
});

test('forwards chat, like, gift with uid in game mode', async () => {
  const admin = await open('admin');
  const game = await open('game');
  const got = [];
  game.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.type === 'game') got.push(m); };
  admin.send(JSON.stringify({ type: 'scenario', id: 'runner' }));
  await sleep(400);
  admin.send(JSON.stringify({ type: 'chat', name: 'Budi', text: 'aku dukung arsenal' }));
  await sleep(600);
  const chat = got.find((m) => m.kind === 'chat' && m.name === 'Budi');
  assert.ok(chat, `pesan chat nggak diteruskan: ${JSON.stringify(got)}`);
  assert.equal(chat.text, 'aku dukung arsenal');
  assert.equal(chat.uid, 'manual-Budi');
  admin.close();
  game.close();
});

test('long comment is forwarded without cutting the team name', async () => {
  const admin = await open('admin');
  const game = await open('game');
  const got = [];
  game.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.type === 'game') got.push(m); };
  admin.send(JSON.stringify({ type: 'scenario', id: 'runner' }));
  await sleep(400);
  admin.send(JSON.stringify({ type: 'chat', name: 'Dodi', text: 'semangat terus ya kak aku dukung arsenal' }));
  await sleep(600);
  assert.equal(got.find((m) => m.kind === 'chat' && m.name === 'Dodi')?.text, 'semangat terus ya kak aku dukung arsenal');
  admin.close();
  game.close();
});

test('avatar is forwarded so the arena can pin gifters', async () => {
  const admin = await open('admin');
  const game = await open('game');
  const got = [];
  game.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.type === 'game') got.push(m); };
  admin.send(JSON.stringify({ type: 'scenario', id: 'runner' }));
  await sleep(400);
  admin.send(JSON.stringify({ type: 'chat', name: 'Lala', text: 'mu', avatar: 'https://p16.tiktokcdn.com/lala.jpg' }));
  await sleep(600);
  assert.equal(got.find((m) => m.kind === 'chat' && m.name === 'Lala')?.avatar, 'https://p16.tiktokcdn.com/lala.jpg');
  admin.close();
  game.close();
});

test('game page can ask the commentator to speak (game mode only)', async () => {
  const admin = await open('admin');
  const game = await open('game');
  const got = [];
  game.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.type === 'speak') got.push(m); };
  admin.send(JSON.stringify({ type: 'scenario', id: 'ramalan' }));
  await sleep(400);
  game.send(JSON.stringify({ type: 'say', text: 'ini harusnya diam' }));
  admin.send(JSON.stringify({ type: 'scenario', id: 'runner' }));
  await sleep(400);
  game.send(JSON.stringify({ type: 'say', text: 'Ronde satu! MU lawan Arsenal!', prio: true }));
  for (let i = 0; i < 40 && !got.some((m) => m.phase === 'game'); i++) await sleep(250);
  const line = got.find((m) => m.phase === 'game');
  assert.ok(line, 'komentator nggak ngomong');
  assert.match(line.text, /MU lawan Arsenal/);
  assert.ok(!got.some((m) => /harusnya diam/.test(m.text)), 'skenario non-game nggak boleh ikut ngomong');
  admin.close();
  game.close();
});

test('important commentator lines queue in order instead of overwriting each other', async () => {
  const admin = await open('admin');
  const game = await open('game');
  const got = [];
  game.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.type === 'speak' && m.phase === 'game') got.push(m.text); };
  admin.send(JSON.stringify({ type: 'scenario', id: 'runner' }));
  await sleep(400);
  game.send(JSON.stringify({ type: 'say', text: 'Satu.', prio: true }));
  game.send(JSON.stringify({ type: 'say', text: 'Dua K.O.!', prio: true }));
  game.send(JSON.stringify({ type: 'say', text: 'Tiga ronde baru!', prio: true }));
  for (let i = 0; i < 120 && got.length < 3; i++) await sleep(250);
  assert.deepEqual(got.slice(0, 3), ['Satu.', 'Dua K.O.!', 'Tiga ronde baru!']);
  admin.close();
  game.close();
});
