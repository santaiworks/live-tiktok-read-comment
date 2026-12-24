// Biro jodoh dukun: cuma yang minta yang dijodohin, gender dari omongan sendiri. Jalanin: node --test tests/matchmaker.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatchmaker, detectGender, detectSeek, wantsJodoh } from '../src/matchmaker.js';

test('recognises a jodoh request', () => {
  for (const t of ['mbah jodohin aku dong', 'jodohku siapa mbah', 'mbah aku jomblo nih', 'cariin pacar mbah', 'kapan aku dapet pacar']) assert.equal(wantsJodoh(t), true, t);
  for (const t of ['mbah khodam aku apa', 'rezeki tahun depan gimana', 'aku cowok']) assert.equal(wantsJodoh(t), false, t);
});

test('cerita tentang pasangan dan pertanyaan ke Mbah tidak memicu biro jodoh', () => {
  const { mm } = setup();
  for (const text of ['aku pacar dia', 'pacarku kok cuek?', 'mbah punya pacar?', 'kapan mbah nikah?', 'jangan jodohin aku', 'gebetan aku marah']) {
    assert.equal(mm.note({ id: 'a', name: 'A' }, text), null, text);
  }
});

test('reads gender only from what the viewer says about themself', () => {
  assert.equal(detectGender('mbah aku cowok jomblo'), 'm');
  assert.equal(detectGender('gw cewe nih cariin jodoh'), 'f');
  assert.equal(detectGender('saya perempuan mbah'), 'f');
  assert.equal(detectGender('cowok'), 'm'); // jawaban pendek waktu ditanya mbah
  assert.equal(detectGender('cewek mbah'), 'f');
  assert.equal(detectGender('cariin cowok mbah'), null); // ini yang dicari, bukan dirinya
  assert.equal(detectGender('jodohin aku mbah'), null);
  assert.equal(detectSeek('cariin cowok mbah'), 'm');
  assert.equal(detectSeek('mau pacar cewek'), 'f');
  assert.equal(detectSeek('aku cowok'), null);
});

function setup() {
  let t = 0;
  const mm = createMatchmaker({ now: () => t, windowMin: 30 });
  return { mm, go: (min) => { t += min * 60_000; } };
}

test('asks for gender when unknown', () => {
  const { mm } = setup();
  assert.deepEqual(mm.note({ id: 'u1', name: 'Budi' }, 'mbah jodohin aku'), { status: 'ask-gender' });
});

test('gender given in a later short answer is used', () => {
  const { mm } = setup();
  mm.note({ id: 'f1', name: 'Sari' }, 'aku cewek, jodohin mbah');
  mm.note({ id: 'm1', name: 'Budi' }, 'mbah jodohin aku');
  const r = mm.note({ id: 'm1', name: 'Budi' }, 'cowok');
  assert.equal(r.status, 'match');
  assert.equal(r.partner.name, 'Sari');
});

test('no partner yet, then matched both ways and stays the same', () => {
  const { mm } = setup();
  assert.equal(mm.note({ id: 'm1', name: 'Budi' }, 'aku cowok jomblo mbah').status, 'none');
  const r = mm.note({ id: 'f1', name: 'Sari' }, 'aku cewek cariin jodoh');
  assert.deepEqual([r.status, r.partner.name], ['match', 'Budi']);
  // Budi nanya lagi: dikasih tahu udah dijodohin sama Sari, bukan orang lain
  mm.note({ id: 'f2', name: 'Rina' }, 'aku cewek jodohin dong');
  const again = mm.note({ id: 'm1', name: 'Budi' }, 'mbah jodohku gimana');
  assert.deepEqual([again.status, again.partner.name], ['match', 'Sari']);
});

test('a taken viewer is not given to someone else', () => {
  const { mm } = setup();
  mm.note({ id: 'm1', name: 'Budi' }, 'aku cowok jodohin');
  mm.note({ id: 'f1', name: 'Sari' }, 'aku cewek jodohin'); // Sari-Budi
  assert.equal(mm.note({ id: 'f2', name: 'Rina' }, 'aku cewek jodohin').status, 'none');
});

test('respects who they are looking for', () => {
  const { mm } = setup();
  mm.note({ id: 'f1', name: 'Sari' }, 'aku cewek jodohin');
  mm.note({ id: 'm2', name: 'Andi' }, 'aku cowok jodohin, cariin cowok'); // Andi nyari cowok, Sari nggak cocok
  const r = mm.note({ id: 'm1', name: 'Budi' }, 'aku cowok cariin cowok mbah');
  assert.deepEqual([r.status, r.partner.name], ['match', 'Andi']);
});

test('people who never asked are never picked', () => {
  const { mm } = setup();
  mm.note({ id: 'f1', name: 'Sari' }, 'aku cewek, khodam aku apa'); // nggak minta jodoh
  assert.equal(mm.note({ id: 'm1', name: 'Budi' }, 'aku cowok jodohin').status, 'none');
});

test('requests older than the window are forgotten', () => {
  const { mm, go } = setup();
  mm.note({ id: 'f1', name: 'Sari' }, 'aku cewek jodohin');
  go(31);
  assert.equal(mm.note({ id: 'm1', name: 'Budi' }, 'aku cowok jodohin').status, 'none');
});

test('ignores text that is not about jodoh from someone with no request', () => {
  const { mm } = setup();
  assert.equal(mm.note({ id: 'u1', name: 'Budi' }, 'rezeki aku gimana'), null);
});

test('later comments about other topics are left alone', () => {
  const { mm } = setup();
  assert.equal(mm.note({ id: 'u1', name: 'Budi' }, 'mbah jodohin aku').status, 'ask-gender');
  assert.equal(mm.note({ id: 'u1', name: 'Budi' }, 'resolusi aku tahun depan apa mbah'), null);
  // jawaban gender tetap dipakai
  assert.equal(mm.note({ id: 'u1', name: 'Budi' }, 'cowok').status, 'none');
  // sudah dipasangkan, lalu nanya rezeki: nggak diungkit jodohnya
  mm.note({ id: 'f1', name: 'Sari' }, 'aku cewek jodohin');
  assert.equal(mm.note({ id: 'u1', name: 'Budi' }, 'rezeki aku gimana mbah'), null);
});

test('gender is asked only once', () => {
  const { mm } = setup();
  assert.equal(mm.note({ id: 'u1', name: 'Budi' }, 'jodohku siapa mbah').status, 'ask-gender');
  assert.equal(mm.note({ id: 'u1', name: 'Budi' }, 'jodohku kapan datang mbah').status, 'unknown');
});
