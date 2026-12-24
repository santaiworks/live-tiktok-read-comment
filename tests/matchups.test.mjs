// Daftar pertandingan battle dari admin ("MU vs Arsenal" per baris). Jalanin: node --test tests/matchups.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMatchups, formatMatchups } from '../src/matchups.js';

test('one line per match, "vs" in any case', () => {
  const m = parseMatchups('MU vs Arsenal\nPersib VS Persija\n\n  Real Madrid  vs.  Barcelona ');
  assert.deepEqual(m.map((x) => [x.a.name, x.b.name]), [['MU', 'Arsenal'], ['Persib', 'Persija'], ['Real Madrid', 'Barcelona']]);
});

test('keys: A/B plus team words, ambiguous words left out', () => {
  const [m] = parseMatchups('Real Madrid vs Barcelona');
  assert.deepEqual(m.a.keys, ['a', '1', 'madrid']);
  assert.deepEqual(m.b.keys, ['b', '2', 'barcelona']);
  assert.deepEqual(parseMatchups('MU vs Arsenal')[0].a.keys, ['a', '1', 'mu']);
});

test('optional hex color per team, otherwise palette or previous color', () => {
  const [m] = parseMatchups('Persib #1565c0 vs Persija #E53935');
  assert.equal(m.a.name, 'Persib');
  assert.equal(m.a.color, '#1565C0');
  assert.equal(m.b.color, '#E53935');
  const prev = [{ a: { name: 'MU', color: '#111111' }, b: { name: 'Arsenal', color: '#222222' } }];
  const [k] = parseMatchups('MU vs Arsenal', prev);
  assert.equal(k.a.color, '#111111');
  assert.equal(k.b.color, '#222222');
  const [n] = parseMatchups('Kucing vs Anjing');
  assert.match(n.a.color, /^#[0-9A-F]{6}$/);
  assert.notEqual(n.a.color, n.b.color);
});

test('bad lines are skipped, names trimmed and limited', () => {
  const m = parseMatchups('cuma satu tim\nvs Arsenal\nMU vs\nA <script> vs B\n' + 'X'.repeat(50) + ' vs Y');
  assert.deepEqual(m.map((x) => [x.a.name, x.b.name]), [['A script', 'B'], ['X'.repeat(20), 'Y']]);
});

test('same team on both sides is skipped, max 20 matches', () => {
  assert.equal(parseMatchups('MU vs mu').length, 0);
  assert.equal(parseMatchups(Array.from({ length: 30 }, (_, i) => `T${i} vs U${i}`).join('\n')).length, 20);
});

test('format back to text for the admin box', () => {
  assert.equal(formatMatchups(parseMatchups('MU vs Arsenal\nPersib vs Persija')), 'MU vs Arsenal\nPersib vs Persija');
});
