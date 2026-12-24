// Logika ronde & poin battle tim. Jalanin: node --test tests/battle-core.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createBattle } from '../public/battle/battle-core.js';

const CFG = {
  lobbySec: 15, roundSec: 90, resultSec: 10, koLead: 300, superCoins: 30,
  points: { comment: 1, commentGapSec: 3, likeEvery: 10, like: 1, giftMul: 5 },
  giftTeam: { Rose: 'A', TikTok: 'B' },
  matchups: [
    { a: { name: 'MU', color: '#DA291C', keys: ['a', 'mu', '1', 'manchester', 'united'] },
      b: { name: 'Arsenal', color: '#1E4FA8', keys: ['b', 'arsenal', '2', 'gunners'] } },
    { a: { name: 'Real Madrid', color: '#F2F2F2', keys: ['a', 'madrid', 'real', '1'] },
      b: { name: 'Barcelona', color: '#A50044', keys: ['b', 'barca', 'barcelona', '2'] } },
  ],
};

function setup(cfg = CFG) {
  let t = 1_000_000;
  const clock = { now: () => t, go: (sec) => { t += sec * 1000; } };
  const b = createBattle(cfg, { now: clock.now, rand: () => 0 });
  return { b, clock };
}
// lobi -> fight
function toFight(b, clock) { clock.go(CFG.lobbySec); b.tick(); assert.equal(b.state().phase, 'fight'); }

test('phases follow cfg seconds', () => {
  const { b, clock } = setup();
  assert.equal(b.state().phase, 'lobby');
  clock.go(14); assert.equal(b.tick(), null);
  clock.go(1); assert.deepEqual(b.tick()?.phase, 'fight');
  clock.go(90); const r = b.tick();
  assert.equal(r.phase, 'result'); assert.equal(r.winner, 'draw'); assert.equal(r.ko, false);
  clock.go(10); assert.equal(b.tick().phase, 'lobby');
});

test('comment keyword picks team; points only during fight', () => {
  const { b, clock } = setup();
  assert.deepEqual(b.chat('u1', 'Budi', 'A'), { team: 'A', points: 0 });
  toFight(b, clock);
  assert.deepEqual(b.chat('u1', 'Budi', 'mu!'), { team: 'A', points: 1 });
  assert.equal(b.state().score.A, 1);
  assert.deepEqual(b.chat('u2', 'Sari', 'halo semua'), { team: null, points: 0 });
});

test('comment points rate-limited per viewer', () => {
  const { b, clock } = setup();
  toFight(b, clock);
  b.chat('u1', 'Budi', 'a'); clock.go(1); b.chat('u1', 'Budi', 'a');
  assert.equal(b.state().score.A, 1);
  clock.go(3); b.chat('u1', 'Budi', 'a');
  assert.equal(b.state().score.A, 2);
});

test('switching team keeps old points on old team', () => {
  const { b, clock } = setup();
  toFight(b, clock);
  b.chat('u1', 'Budi', 'a'); clock.go(4);
  assert.equal(b.chat('u1', 'Budi', 'b').team, 'B');
  assert.deepEqual(b.state().score, { A: 1, B: 1 });
  assert.equal(b.gift('u1', 'Budi', 'Donut', 1, 1).team, 'B');
});

test('keyword inside sentence is recognized', () => {
  const { b } = setup();
  assert.equal(b.chat('u1', 'Budi', 'aku dukung ARSENAL dong!!').team, 'B');
  assert.equal(b.chat('u2', 'Sari', 'mu vs arsenal seru').team, null); // dua tim disebut: abaikan
});

test('Rose goes to A and TikTok to B regardless of pick', () => {
  const { b, clock } = setup();
  toFight(b, clock);
  b.chat('u1', 'Budi', 'b');
  assert.deepEqual(b.gift('u1', 'Budi', 'rose', 1, 3), { team: 'A', points: 15, super: false });
  b.chat('u2', 'Sari', 'a');
  assert.equal(b.gift('u2', 'Sari', 'TikTok', 1, 1).team, 'B');
});

test('other gift follows pick, else losing team', () => {
  const { b, clock } = setup();
  toFight(b, clock);
  b.chat('u1', 'Budi', 'arsenal');
  assert.equal(b.gift('u1', 'Budi', 'Donut', 30, 1).team, 'B');
  assert.equal(b.gift('u1', 'Budi', 'Donut', 30, 1).super, true);
  // B unggul jauh -> penonton tanpa tim bantu A
  assert.equal(b.gift('u9', 'Anon', 'Donut', 1, 1).team, 'A');
});

test('like every 10 taps gives 1 point', () => {
  const { b, clock } = setup();
  toFight(b, clock);
  b.chat('u1', 'Budi', 'a');
  assert.equal(b.like('u1', 'Budi', 6).points, 0);
  assert.deepEqual(b.like('u1', 'Budi', 6), { team: 'A', points: 1 });
  assert.equal(b.like('u1', 'Budi', 25).points, 2);
  assert.equal(b.state().score.A, 1 + 1 + 2);
});

test('ko when lead reaches koLead', () => {
  const { b, clock } = setup();
  toFight(b, clock);
  b.gift('u1', 'Budi', 'Rose', 60, 1); // 300 poin
  const r = b.tick();
  assert.equal(r.phase, 'result'); assert.equal(r.winner, 'A'); assert.equal(r.ko, true);
  assert.equal(b.gift('u1', 'Budi', 'Rose', 1, 1).points, 0); // setelah KO poin berhenti
});

test('draw when time runs out level', () => {
  const { b, clock } = setup();
  toFight(b, clock);
  b.chat('u1', 'Budi', 'a'); b.chat('u2', 'Sari', 'b');
  clock.go(90);
  const r = b.tick();
  assert.equal(r.winner, 'draw'); assert.equal(r.ko, false);
});

test('mvp lists top 3 per team', () => {
  const { b, clock } = setup();
  toFight(b, clock);
  b.gift('u1', 'Budi', 'Rose', 1, 1);
  b.gift('u2', 'Sari', 'Rose', 1, 4);
  b.gift('u3', 'Joko', 'Rose', 1, 2);
  b.gift('u4', 'Rina', 'Rose', 1, 3);
  b.gift('u5', 'Dodi', 'TikTok', 1, 1);
  const mvp = b.state().mvp;
  assert.deepEqual(mvp.A.map((m) => m.name), ['Sari', 'Rina', 'Joko']);
  assert.deepEqual(mvp.A[0], { name: 'Sari', points: 20 });
  assert.deepEqual(mvp.B, [{ name: 'Dodi', points: 5 }]);
});

test('next round uses next matchup and resets picks', () => {
  const { b, clock } = setup();
  assert.equal(b.state().matchup.a.name, 'MU');
  b.chat('u1', 'Budi', 'arsenal');
  toFight(b, clock); clock.go(90); b.tick(); clock.go(10); b.tick();
  const s = b.state();
  assert.equal(s.phase, 'lobby'); assert.equal(s.round, 2);
  assert.equal(s.matchup.a.name, 'Real Madrid');
  assert.deepEqual(s.score, { A: 0, B: 0 });
  assert.deepEqual(s.mvp, { A: [], B: [] });
  toFight(b, clock);
  assert.equal(b.gift('u1', 'Budi', 'Donut', 1, 1).team, 'A'); // pilihan lama hilang -> tim kalah (seri -> rand 0 = A)
});

test('gift outside fight is banked into the next fight', () => {
  const { b, clock } = setup();
  const r = b.gift('u1', 'Budi', 'Rose', 1, 2);
  assert.deepEqual(r, { team: 'A', points: 0, super: false, banked: 10 });
  toFight(b, clock);
  assert.equal(b.state().score.A, 10);
  assert.deepEqual(b.state().mvp.A, [{ name: 'Budi', points: 10 }]);
  clock.go(90); b.tick(); // hasil
  assert.equal(b.gift('u2', 'Sari', 'TikTok', 1, 1).banked, 5);
  clock.go(10); b.tick(); clock.go(15); b.tick(); // ronde 2 mulai
  assert.deepEqual(b.state().score, { A: 0, B: 5 });
});

test('everyday chat does not pick a team by accident', () => {
  const { b } = setup();
  assert.equal(b.chat('u1', 'Budi', 'b aja').team, null);
  assert.equal(b.chat('u2', 'Sari', 'semangat mu kak').team, null);
  assert.equal(b.chat('u3', 'Joko', 'MU juara!').team, 'A');
  assert.equal(b.chat('u4', 'Rina', 'B').team, 'B');
  assert.equal(b.chat('u5', 'Dodi', 'semangat terus ya kak aku dukung arsenal').team, 'B');
});

test('command prefix like "!tim a" still picks a team', () => {
  const { b } = setup();
  assert.equal(b.chat('u1', 'Budi', '!tim a').team, 'A');
  assert.equal(b.chat('u2', 'Sari', '!tim mu gas').team, 'A');
});

test('front follows lead toward KO edge', () => {
  const { b, clock } = setup();
  assert.equal(b.state().front, 0.5);
  toFight(b, clock);
  b.gift('u1', 'Budi', 'Rose', 30, 1); // A unggul 150 = setengah jalan ke KO
  assert.equal(b.state().front, 0.75);
});

test('wins only go up when a team wins a round', () => {
  const { b, clock } = setup({ ...CFG, matchups: [CFG.matchups[0]] });
  assert.deepEqual(b.state().wins, { A: 0, B: 0 });
  toFight(b, clock);
  b.chat('u1', 'Budi', 'a');
  assert.deepEqual(b.state().wins, { A: 0, B: 0 }); // komen nggak nambah angka menang
  clock.go(90); b.tick(); // MU menang
  assert.deepEqual(b.state().wins, { A: 1, B: 0 });
  clock.go(10); b.tick(); toFight(b, clock); clock.go(90); b.tick(); // seri
  assert.deepEqual(b.state().wins, { A: 1, B: 0 });
});

test('wins can be restored (persisted between page reloads)', () => {
  const b = createBattle(CFG, { wins: { MU: 4, Arsenal: 2 } });
  assert.deepEqual(b.state().wins, { A: 4, B: 2 });
  assert.deepEqual(b.allWins(), { MU: 4, Arsenal: 2 });
});

test('one gift is capped so it cannot KO alone', () => {
  const { b, clock } = setup({ ...CFG, points: { ...CFG.points, giftCap: 120 } });
  toFight(b, clock);
  assert.equal(b.gift('u1', 'Budi', 'Rose', 299, 1).points, 120);
  assert.equal(b.state().phase, 'fight');
});

test('tug-of-war config: every comment moves the line visibly', () => {
  const tug = JSON.parse(fs.readFileSync(new URL('../scenarios/battle.json', import.meta.url), 'utf8')).scene.battle;
  const { b, clock } = setup({ ...tug, matchups: CFG.matchups });
  clock.go(tug.lobbySec); b.tick();
  const before = b.state().front;
  b.chat('u1', 'Budi', 'mu');
  const px = (b.state().front - before) * 780; // lebar jalur garis di arena
  assert.ok(px >= 20, `komen cuma geser ${px.toFixed(1)}px`);
});
