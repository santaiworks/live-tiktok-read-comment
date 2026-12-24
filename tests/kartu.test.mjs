import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Kartu Pelukan (scene.card). Engine dijalankan di proses terpisah supaya timer dan penyimpanannya terisolasi.
const mode = process.argv.find((a) => a.startsWith('--fixture='))?.split('=')[1];
if (!mode) {
  for (const [m, name] of [['ai', 'Kartu memakai kalimat penguat dari AI'], ['mati', 'AI mati: kartu memakai kalimat cadangan'], ['krisis', 'Pesan krisis tidak pernah dapat kartu']])
    test(name, () => {
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), `--fixture=${m}`], { encoding: 'utf8', timeout: 15000 });
      assert.equal(r.status, 0, r.stdout + r.stderr);
    });
} else {
  const { card } = JSON.parse(fs.readFileSync(new URL('../scenarios/curhat.json', import.meta.url), 'utf8')).scene;
  fs.writeFileSync = () => {};
  const { createEngine } = await import('../src/engine.js');
  globalThis.setInterval = () => 0;
  const realTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...a) => realTimeout(fn, Math.min(ms || 0, 5), ...a); // percepat jeda bicara
  let current = null;
  const verdict = new Promise((resolve) => {
    const engine = createEngine({
      scenarioId: 'curhat', hasOverlay: () => false,
      ai: {
        enabled: () => mode !== 'mati', moderate: async () => ({ ok: true }), yap: async () => null,
        reply: async ({ onTags }) => { onTags({ penguat: 'Capek bukan berarti kalah.' }); return 'Wajar banget kak.'; },
      },
      tts: { say: async () => null },
      broadcast: (m) => { const c = (m.state || m).current; if (c?.phase === 'verdict' && !c.entry.npc) { current = c; resolve(); } },
    });
    engine.setLive(true);
    engine.onChat({ user: { id: 'a', name: 'Ayu' }, text: mode === 'krisis' ? '!curhat aku pengen bunuh diri' : '!curhat capek lembur terus' });
    realTimeout(resolve, 8000);
  });
  await verdict;
  assert.ok(current, 'giliran harus sampai ke jawaban');
  if (mode === 'ai') assert.equal(current.card.text, 'Capek bukan berarti kalah.');
  if (mode === 'mati') assert.ok(card.fallback.includes(current.card.text));
  if (mode === 'krisis') assert.equal(current.card, null);
  process.exit(0);
}
