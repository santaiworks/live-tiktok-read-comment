import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Isolasi timer, file watcher, dan penyimpanan riwayat engine.
if (!process.argv.includes('--fixture')) {
  test('Mbah menerima komentar terbaru setelah riwayat, termasuk untuk pendukung live', async t => {
    const { default: fs } = await import('node:fs');
    t.mock.method(fs, 'watch', () => ({})); // moderasi biasanya memantau file selama server hidup
    const { createAI } = await import('../src/ai.js');
    const { loadScenario } = await import('../src/config.js');
    const scenario = loadScenario('ramalan');
    const ai = createAI({ AI_API_KEY: 'test' });
    const history = [{ q: 'kenapa aku disia-siain?', a: 'Kamu lagi merasa diabaikan, Kak?' }];
    let messages;
    t.mock.method(globalThis, 'fetch', async (_, opts) => {
      messages = JSON.parse(opts.body).messages;
      return Response.json({ choices: [{ message: { content: 'Maksudnya saluran apa, Kak?\nKARTU: -\nTOPIK: lain\nKHODAM: -' } }] });
    });
    for (const reader of [null, 'like', 'gift']) {
      const entry = { name: 'Ayu', reason: 'mbah punya saluran?', reader };
      const line = await ai.reply({ scenario, entry, history, approved: true });
      assert.equal(line, 'Maksudnya saluran apa, Kak?');
      assert.deepEqual(messages.map(m => m.role), ['system', 'user', 'assistant', 'user']);
      assert.equal(JSON.parse(messages[1].content).komentar, history[0].q);
      assert.equal(messages[2].content, history[0].a);
      assert.deepEqual(JSON.parse(messages[3].content), { nama: 'Ayu', komentar: entry.reason });
      assert.match(messages[0].content, /Jawab komentar terbaru/);
      assert.doesNotMatch(messages[0].content, /sebut masalah lucu|tebak soal:|TIDAK dibacakan ke penonton lain/);
    }
  });
  test('ramalan menunggu live, menyaring komentar, dan hanya memanggil tamu atas permintaan', () => {
    const result = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--fixture'], {
      encoding: 'utf8', timeout: 10000, env: { ...process.env, AI_ONLY_FOR_GIFTERS: 'false' },
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });
} else {
  const { default: fs } = await import('node:fs');
  fs.writeFileSync = () => {};
  const { createEngine } = await import('../src/engine.js');
  const intervals = [], events = [], voices = [], calls = [];
  let now = Date.now();
  Date.now = () => now;
  globalThis.setInterval = fn => intervals.push(fn);
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const engine = createEngine({
    scenarioId: 'ramalan', hasOverlay: () => true,
    ai: {
      enabled: () => true,
      moderate: async text => { calls.push('moderate'); return { ok: !text.includes('tolak'), label: 'lainnya' }; },
      reply: async args => {
        calls.push('reply');
        assert.equal(args.recent, undefined);
        assert.equal(args.examples, undefined);
        assert.deepEqual(args.extra, {});
        return null;
      },
      yap: async () => { calls.push('yap'); return 'cerita'; },
    },
    tts: { say: async (text, voice) => { voices.push({ text, voice }); return '/audio'; } },
    broadcast(m) {
      events.push(m);
      if (m.type === 'speak') queueMicrotask(() => engine.onSpoken(m.id));
    },
  });
  const advance = async ms => {
    now += ms;
    for (const tick of intervals) tick();
    await flush();
  };
  const chat = text => engine.onChat({ user: { id: 'test', name: 'Dewi' }, text });
  const speech = () => events.filter(e => e.type === 'speak');
  await advance(300000);
  assert.equal(engine.snapshot().ai, false);
  assert.equal(voices.length, 0);
  engine.setLive(true);
  assert.equal(engine.snapshot().ai, true);
  await advance(34000);
  assert.equal(speech().length, 0);
  await advance(2000);
  assert.deepEqual(speech().map(m => m.phase), ['tip']);
  assert.deepEqual(calls, []);
  chat('!oyen');
  assert.equal(events.find(m => m.type === 'cameo')?.id, 'kucing');
  assert.equal(engine.snapshot().queueSize, 0);
  chat('tolak pesan ini');
  await flush();
  assert.ok(!voices.some(v => v.text.includes('tolak pesan ini')));
  assert.deepEqual(calls, ['moderate']);
  await advance(15000);
  chat('Apa bakatku Mbah?');
  await flush();
  assert.deepEqual(speech().slice(-3).map(m => m.phase), ['call', 'ask', 'verdict']);
  assert.equal(speech().at(-2).text, 'Apa bakatku Mbah?');
  assert.match(speech().at(-1).text, /belum bisa jawab/);
  assert.deepEqual(calls, ['moderate', 'moderate', 'reply']);
  engine.setLive(false);
  assert.equal(engine.snapshot().ai, false);
  await advance(300000);
  assert.deepEqual(calls, ['moderate', 'moderate', 'reply']);
  process.exit(0);
}
