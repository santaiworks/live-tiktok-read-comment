// Ingatan obrolan per penonton, tahan restart server. Jalanin: node --test tests/chat-memory.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createChatMemory } from '../src/chat-memory.js';

const tmp = () => path.join(os.tmpdir(), `chatmem-${process.pid}-${Math.random().toString(36).slice(2)}.json`);

function setup(file = tmp(), cfg = { turns: 3, minutes: 10 }) {
  let t = 1_000_000;
  const mem = createChatMemory({ file, cfg: () => cfg, now: () => t, saveDelayMs: 0 });
  return { mem, file, go: (min) => { t += min * 60_000; }, at: () => t };
}

test('remembers the last N turns per scenario and viewer', () => {
  const { mem } = setup();
  for (let i = 1; i <= 4; i++) mem.remember('ramalan', 'u1', `tanya ${i}`, `jawab ${i}`);
  assert.deepEqual(mem.recall('ramalan', 'u1').map((h) => h.q), ['tanya 2', 'tanya 3', 'tanya 4']);
  assert.deepEqual(mem.recall('warung', 'u1'), []);
  assert.deepEqual(mem.recall('ramalan', 'u2'), []);
});

test('forgets after the configured minutes of silence', () => {
  const { mem, go } = setup();
  mem.remember('ramalan', 'u1', 'halo mbah', 'halo cu');
  go(9);
  assert.equal(mem.recall('ramalan', 'u1').length, 1);
  go(2);
  assert.equal(mem.recall('ramalan', 'u1').length, 0);
});

test('survives a restart (saved to file and loaded again)', () => {
  const file = tmp();
  const a = setup(file);
  a.mem.remember('ramalan', 'u1', 'khodam aku apa mbah', 'khodammu kucing oren');
  a.mem.flush();
  const b = createChatMemory({ file, cfg: () => ({ turns: 3, minutes: 10 }), now: () => a.at() + 60_000, saveDelayMs: 0 });
  assert.deepEqual(b.recall('ramalan', 'u1').map((h) => h.a), ['khodammu kucing oren']);
  fs.rmSync(file, { force: true });
});

test('expired entries are not loaded back, broken file is ignored', () => {
  const file = tmp();
  const a = setup(file);
  a.mem.remember('ramalan', 'u1', 'lama', 'lama');
  a.mem.flush();
  const b = createChatMemory({ file, cfg: () => ({ turns: 3, minutes: 10 }), now: () => a.at() + 11 * 60_000, saveDelayMs: 0 });
  assert.deepEqual(b.recall('ramalan', 'u1'), []);
  fs.writeFileSync(file, '{rusak');
  const c = createChatMemory({ file, cfg: () => ({ turns: 3, minutes: 10 }), saveDelayMs: 0 });
  assert.deepEqual(c.recall('ramalan', 'u1'), []);
  fs.rmSync(file, { force: true });
});

test('turns 0 turns memory off', () => {
  const { mem } = setup(tmp(), { turns: 0, minutes: 10 });
  mem.remember('ramalan', 'u1', 'a', 'b');
  assert.deepEqual(mem.recall('ramalan', 'u1'), []);
});

test('caps number of viewers kept', () => {
  const { mem } = setup();
  for (let i = 0; i < 1005; i++) mem.remember('ramalan', `u${i}`, 'q', 'a');
  assert.equal(mem.size(), 1000);
  assert.deepEqual(mem.recall('ramalan', 'u0'), []); // yang paling lama dibuang
  assert.equal(mem.recall('ramalan', 'u1004').length, 1);
});
