// Komentator battle: kapan ngomong & kalimat apa. Jalanin: node --test tests/commentator.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCommentator } from '../public/battle/commentator.js';

function setup(lines = {}) {
  let t = 0;
  const said = [];
  const c = createCommentator(lines, { say: (text, prio) => said.push({ text, prio }), now: () => t, rand: () => 0 });
  const S = (over = {}) => ({ phase: 'fight', round: 1, endsAt: 90_000, front: 0.5, score: { A: 0, B: 0 },
    matchup: { a: { name: 'MU' }, b: { name: 'Arsenal' } }, mvp: { A: [], B: [] }, ...over });
  return { c, said, S, go: (sec) => { t += sec * 1000; } };
}

test('round, fight and result lines are priority and filled with names', () => {
  const { c, said, S } = setup();
  c.phase({ phase: 'lobby' }, S({ phase: 'lobby' }));
  c.phase({ phase: 'fight' }, S());
  c.phase({ phase: 'result', winner: 'A', ko: true }, S({ phase: 'result', mvp: { A: [{ name: 'Rina', points: 50 }], B: [] } }));
  assert.equal(said.length, 3);
  assert.ok(said.every((x) => x.prio));
  assert.match(said[0].text, /MU.*Arsenal/);
  assert.match(said[2].text, /MU/);
  assert.match(said[2].text, /Rina/);
  assert.ok(!said.some((x) => /\{/.test(x.text)), 'nggak boleh ada {placeholder} tersisa');
});

test('draw result uses draw line', () => {
  const { c, said, S } = setup({ draw: ['Seri bos!'] });
  c.phase({ phase: 'result', winner: 'draw', ko: false }, S({ phase: 'result' }));
  assert.equal(said[0].text, 'Seri bos!');
});

test('small gifts are throttled, super gifts always shouted', () => {
  const { c, said, S, go } = setup();
  c.gift({ name: 'Budi', gift: 'Rose', team: 'A', super: false }, S());
  c.gift({ name: 'Sari', gift: 'Rose', team: 'A', super: false }, S());
  assert.equal(said.length, 1);
  go(1);
  c.gift({ name: 'Dodi', gift: 'Doughnut', team: 'B', super: true }, S());
  assert.equal(said.length, 2);
  assert.match(said[1].text, /Dodi/);
  assert.match(said[1].text, /Arsenal/);
  go(7);
  c.gift({ name: 'Sari', gift: 'Rose', team: 'A', super: false }, S());
  assert.equal(said.length, 3);
});

test('near-KO edge is called once per side until it recovers', () => {
  const { c, said, S, go } = setup();
  c.tick(S({ front: 0.9, score: { A: 270, B: 0 } }));
  go(6); c.tick(S({ front: 0.92, score: { A: 280, B: 0 } }));
  assert.equal(said.length, 1);
  assert.match(said[0].text, /Arsenal/); // yang kepepet
  go(6); c.tick(S({ front: 0.5 }));
  go(6); c.tick(S({ front: 0.88, score: { A: 260, B: 0 } }));
  assert.equal(said.length, 2);
});

test('lead change is announced', () => {
  const { c, said, S, go } = setup();
  c.tick(S({ score: { A: 10, B: 0 } }));
  go(6); c.tick(S({ score: { A: 10, B: 30 } }));
  assert.equal(said.length, 1);
  assert.match(said[0].text, /Arsenal/);
});

test('time warnings at 30 and 10 seconds, once each', () => {
  const { c, said, S, go } = setup();
  go(61); c.tick(S());
  go(1); c.tick(S());
  go(19); c.tick(S());
  assert.equal(said.length, 2);
});

test('quiet fight gets a hype line after 15s without input', () => {
  const { c, said, S, go } = setup();
  c.phase({ phase: 'fight' }, S());
  said.length = 0;
  go(10); c.input(); go(10); c.tick(S({ endsAt: 999_999 }));
  assert.equal(said.length, 0);
  go(6); c.tick(S({ endsAt: 999_999 }));
  assert.equal(said.length, 1);
  assert.match(said[0].text, /MU|Arsenal/);
});

test('commentary can be turned off', () => {
  const { c, said, S } = setup({ on: false });
  c.phase({ phase: 'lobby' }, S({ phase: 'lobby' }));
  assert.equal(said.length, 0);
});
