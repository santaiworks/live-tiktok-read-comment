// Awas Ada Bos! — versi LIVE (TikTok). Disalin dari mrncstore/game-pixel-runner/game.js:
// aset, fisika, rintangan & gambar sama persis; menu, mic, API & peringkat online dibuang.
// Maskot lari pakai autopilot, rintangan cuma muncul dari gift penonton (lihat runner/live.js).
const W = 960, H = 680, GROUND = 614, HERO_X = 250; // portrait: canvas ditinggiin (dulu 540 / 474)
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const $ = (id) => document.getElementById(id);
const S = 'sprites/';
const IS_TOUCH = matchMedia('(pointer: coarse)').matches;

// ---------------------------------------------------------------- assets
const IMG = {};
function load(key, src, tries = 4) {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => { IMG[key] = im; res(); };
    im.onerror = () => {
      if (tries > 1) setTimeout(() => load(key, src, tries - 1).then(res), 250);
      else { console.warn('missing', src); res(); }
    };
    im.src = src;
  });
}
const frames = (base, n) => Array.from({ length: n }, (_, i) => `${base}_${String(i + 1).padStart(2, '0')}`);
const ANIM = {
  run: frames('hero/hero_run', 6), jump: frames('hero/hero_jump', 3), slide: frames('hero/hero_slide', 2),
  boss: frames('chasers/micromanager_boss_run', 4), gossip: frames('chasers/office_gossip_run', 4),
  coin: frames('pickups/coin', 6),
};
const GROUND_OBS = ['jammed_printer', 'fingerprint_gate', 'deadline_stack', 'overtime_desk', 'monday_alarm', 'commute_gridlock', 'pantry_gallon', 'expense_receipts'];
const AIR_OBS = ['surprise_meeting', 'overnight_group_chat', 'kpi_dashboard', 'vacation_call', 'town_hall_banner'];
const PROJ = ['client_revision', 'hr_warning_letter', 'reply_all_email', 'office_stapler', 'unassigned_ticket'];
const PICKUPS = {
  iced_coffee: { label: 'ES KOPI! KEBAL', fx: 'shield' },
  payday_bonus: { label: 'GAJIAN! +1 NYAWA', fx: 'heal' },
  leave_pass: { label: 'CUTI! SLOW-MO', fx: 'slow' },
  weekend_calendar: { label: 'JUMAT SORE! BERSIH', fx: 'clear' },
  free_snack: { label: 'GORENGAN +50', fx: 'pts50' },
  commuter_pass: { label: 'SALDO KRL +100', fx: 'pts100' },
};
const MILESTONES = [
  [300, 'Lolos absen pagi!'], [600, 'Pengejar mulai ngos-ngosan'], [1000, '1 KM! Grup WA masih rame'],
  [1500, 'Revisi ke-7 lewat!'], [2000, 'Gajian makin deket!'], [3000, 'Kamu legenda kantor'],
  [4000, 'HRD minta tanda tangan'], [5000, 'RESIGN MODE: ON'],
];
let NAMES = {};

async function loadAll() {
  const list = [];
  for (const a of Object.values(ANIM)) for (const k of a) list.push([k, S + k + '.png']);
  for (const k of GROUND_OBS) list.push(['ground/' + k, S + 'ground/' + k + '.png']);
  for (const k of AIR_OBS) list.push(['air/' + k, S + 'air/' + k + '.png']);
  for (const k of PROJ) list.push(['projectiles/' + k, S + 'projectiles/' + k + '.png']);
  for (const k of Object.keys(PICKUPS)) list.push(['pickups/' + k, S + 'pickups/' + k + '.png']);
  for (const k of ['hero/hero_hurt', 'hero/hero_win', 'chasers/micromanager_boss_angry', 'ui/ui_01', 'ui/ui_02'])
    list.push([k, S + k + '.png']);
  for (const k of ['bg_sky', 'bg_city_far', 'bg_office_mid', 'ground_tile']) list.push(['bg/' + k, 'bg/' + k + '.png']);
  list.push(['sw_logo', 'brand/santaiworks-logo.png']);
  await Promise.all(list.map(([k, s]) => load(k, s)));
  try {
    const a = await (await fetch('docs/assets.json')).json();
    for (const x of a) NAMES[x.id] = x.name_id;
  } catch { /* labels are optional */ }
  const g = IMG['bg/ground_tile'];
  if (g) { // first opaque row = top of the floor
    const c = document.createElement('canvas'); c.width = 1; c.height = g.height;
    const cx = c.getContext('2d'); cx.drawImage(g, g.width / 2, 0, 1, g.height, 0, 0, 1, g.height);
    const d = cx.getImageData(0, 0, 1, g.height).data;
    let y = 0; while (y < g.height && d[y * 4 + 3] < 20) y++;
    g.floorTop = y;
  }
  // pixel-art version of the official SantaiWorks logo (downsample, then draw with smoothing off)
  const L = IMG.sw_logo;
  if (L) {
    const pw = 56, ph = Math.round(pw * L.height / L.width);
    const c = document.createElement('canvas'); c.width = pw; c.height = ph;
    const cx = c.getContext('2d'); cx.imageSmoothingEnabled = true; cx.drawImage(L, 0, 0, pw, ph);
    const d = cx.getImageData(0, 0, pw, ph); // hard alpha → crisp pixel edges
    for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 110 ? 255 : 0;
    cx.putImageData(d, 0, 0);
    IMG.sw_pixel = c;
  }
}

// ---------------------------------------------------------------- audio sfx
let actx = null, muted = localStorage.getItem('kdb_mute') === '1';
function sfx(freq, dur = 0.08, type = 'square', vol = 0.05, slide = 0.6) {
  if (muted) return;
  if (!actx) actx = voice.ctx || new (window.AudioContext || window.webkitAudioContext)();
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.value = freq;
  o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), actx.currentTime + dur);
  g.gain.value = vol; g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
  o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + dur);
  voice.muteUntil = performance.now() + dur * 1000 + 120; // our own beeps must not trigger the mic
}
const jingle = (notes) => notes.forEach(([f, t], i) => setTimeout(() => sfx(f, 0.09, 'square', 0.04, 1), t));


// ---------------------------------------------------------------- stub (versi live: tanpa mic/menu/tantangan)
const voice = { muteUntil: 0, ctx: null, gliding: false };
const micOn = false, challenge = null, isDaily = () => false;

// ---------------------------------------------------------------- state
let best = +localStorage.getItem('kdb_live_best') || 0;
let G = null, mode = 'count';         // count | play | over
let wordPop = null, countT = 0, shake = 0, flash = 0, overAt = 0;
const parts = [];
function newGame() {
  G = {
    t: 0, speed: 330, scroll: 0, dist: 0, bonus: 0,
    hero: { y: 0, vy: 0, state: 'run', slideT: 0, slideHold: false, hurtT: 0, inv: 0, jumpBuf: 0, glideT: 0, jumpHeld: false, dustT: 0 },
    danger: 0, cleared: 0, combo: 0, maxCombo: 0, chaser: 'boss', chaserSwitch: 40, caughtT: 0, shoutT: 4, shout: null, beat: false,
    obs: [], picks: [], coins: [], pops: [], nextObs: 0, nextPick: 600, nextBoard: 400, boards: [],
    shield: 0, slow: 0, mile: 0, guard: 0, turbo: 0,
  };
}

// ---------------------------------------------------------------- input (dipakai autopilot)
function doJump() {
  if (mode === 'over') { if (performance.now() - overAt > 900) startRun(); return; }
  if (mode !== 'play' || G.caughtT) return;
  G.hero.jumpBuf = 0.18; G.hero.jumpHeld = true;
}
function releaseJump() { if (G) G.hero.jumpHeld = false; }
function doSlide(on) {
  if (mode !== 'play' || G.caughtT) return;
  const h = G.hero;
  if (on) {
    h.slideHold = true;
    if (h.y < 0) h.vy = Math.max(h.vy, 1100);             // fast-fall when in the air
    else if (h.state !== 'slide') { h.state = 'slide'; h.slideT = 0; sfx(180, 0.07); burst(HERO_X - 20, GROUND - 4, 6, '#BE946B', 120); }
  } else h.slideHold = false;
}

const LINES = {
  boss: [
    ['Besok jangan telat lagi ya.', 'Udah absen belum?', 'Tolong dicek emailnya.', 'Bentar, ada yang mau saya obrolin.'],
    ['Tolong revisi, final_final_v4.', 'Lembur dulu, gaji nanti.', 'Kok chat saya cuma di-read?', 'Meeting 5 menit aja kok.', 'Ini urgent ya, ASAP.'],
    ['Cuti kamu saya tunda dulu ya.', 'Weekend ini standby ya.', 'KPI kamu merah semua lho.', 'Saya CC ke direksi ya.', 'Kita kan keluarga di sini…'],
    ['Resign? Lewatin saya dulu!', 'SAYA BELUM SELESAI NGOMONG!', 'Gaji kamu saya potong!', 'Satu revisi terakhir… janji.', 'KAMU SAYA PROMOSIKAN… JADI LEMBUR TETAP!'],
  ],
  gossip: [
    ['Eh, udah denger belum?', 'Sstt… sini deh.', 'Kamu kok pulang cepet?'],
    ['Katanya kamu dipanggil HRD lho.', 'Aku spill ke grup ya!', 'Si bos ngomongin kamu tadi.'],
    ['Kamu masuk grup WA kedua nggak?', 'Gajimu berapa sih? Kepo dong.', 'Udah aku screenshot ya!'],
    ['SEMUA ORANG UDAH TAHU!', 'Aku forward ke 12 grup!', 'Story-mu aku repost ke kantor!'],
  ],
};
function bossLines(m, who = 'boss') { return LINES[who][m < 500 ? 0 : m < 1500 ? 1 : m < 3000 ? 2 : 3]; }

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
// spawns use their own RNG: seeded by the date in the daily challenge, so everyone gets the same course
function mulberry32(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
let srand = Math.random;
const srnd = (a, b) => a + srand() * (b - a);
const spick = (a) => a[Math.floor(srand() * a.length)];
function fit(img, h, maxW) { let w = img.width * h / img.height; if (maxW && w > maxW) { h = h * maxW / w; w = maxW; } return { w, h }; }
function spawnObstacle() {
  const r = srand();
  let o;
  if (r < 0.5) {
    const id = spick(GROUND_OBS), img = IMG['ground/' + id], { w, h } = fit(img, srnd(62, 84), 150);
    o = { kind: 'ground', id, img, x: W + 20, y: GROUND - h, w, h };
  } else if (r < 0.78) {
    const id = spick(AIR_OBS), img = IMG['air/' + id], { w, h } = fit(img, 74, 140);
    o = { kind: 'air', id, img, x: W + 20, y: GROUND - 62 - h, w, h };
  } else {
    const id = spick(PROJ), img = IMG['projectiles/' + id], { w, h } = fit(img, 44, 92), high = srand() < 0.5;
    o = { kind: 'proj', id, img, w, h, y: high ? GROUND - 66 - h : GROUND - 6 - h, high, x: W + 20 + 208, extra: 260 };
  }
  G.obs.push(o);
  if (o.kind === 'ground' && srand() < 0.5) // coin arc → rewards a long HIHUUU glide
    for (let i = 0; i < 6; i++) G.coins.push({ x: o.x + o.w / 2 - 125 + i * 50, y: GROUND - 130 - Math.sin(i / 5 * Math.PI) * 80 });
}
function spawnPickup() {
  const id = spick(Object.keys(PICKUPS)), img = IMG['pickups/' + id], { w, h } = fit(img, 46, 70);
  G.picks.push({ id, img, x: W + 40, y: srand() < 0.55 ? GROUND - 200 : GROUND - 80, w, h, bob: Math.random() * 6 });
}

// ---------------------------------------------------------------- particles & fx
function burst(x, y, n, color, spd = 220, up = 1) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * (up ? 1 : 2) + (up ? Math.PI : 0);
    parts.push({ x, y, vx: Math.cos(a) * spd * rnd(0.3, 1), vy: Math.sin(a) * spd * rnd(0.3, 1), t: 0, life: rnd(0.35, 0.7), c: color, s: rnd(3, 6) });
  }
}
function pop(text, x, y, color = '#F3EBDD', size = 13) { G.pops.push({ text, x, y, t: 0, color, size }); }

// ---------------------------------------------------------------- update
function heroBox() {
  const h = G.hero;
  if (h.state === 'slide') return { x: HERO_X - 30, y: GROUND - 50 + h.y, w: 70, h: 48 };
  return { x: HERO_X - 22, y: GROUND - 96 + h.y, w: 44, h: 92 };
}
const hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const shrink = (o, f = 0.18) => ({ x: o.x + o.w * f, y: o.y + o.h * f, w: o.w * (1 - 2 * f), h: o.h * (1 - 2 * f) });
const mult = () => 1 + Math.min(4, Math.floor(G.combo / 5));

function update(dt) {
  const h = G.hero;
  G.t += dt;
  if (G.caughtT) { G.caughtT += dt; LIVE.caughtTick(dt); return; }
  const v = G.speed * (G.slow > 0 ? 0.6 : 1) * (G.turbo > 0 ? 2 : 1);
  G.speed = Math.min(LIVE.cfg.maxSpeed, G.speed + 4 * dt); G.turbo = Math.max(0, G.turbo - dt); LIVE.tick(dt, v);
  G.scroll += v * dt; G.dist += v * dt;
  G.shield = Math.max(0, G.shield - dt); G.slow = Math.max(0, G.slow - dt);
  h.inv = Math.max(0, h.inv - dt); h.hurtT = Math.max(0, h.hurtT - dt);

  // milestones
  const m = Math.floor(G.dist / 10);
  if (G.mile < MILESTONES.length && m >= MILESTONES[G.mile][0]) {
    pop(`${MILESTONES[G.mile][0]} M — ${MILESTONES[G.mile][1]}`, W / 2, 150, '#FFD34D', 18);
    jingle([[784, 0], [988, 110], [1318, 220]]); G.mile++;
  }
  G.chaserSwitch -= dt;
  if (G.chaserSwitch <= 0) {
    G.chaser = G.chaser === 'boss' ? 'gossip' : 'boss'; G.chaserSwitch = 40;
    if (!LIVE.drawCrowd || !LIVE.hasCrowd()) pop(G.chaser === 'boss' ? 'BOS BALIK NGEJAR!' : 'REKAN TUKANG SPILL NGEJAR!', W / 2, 120, '#F06432', 16);
  }

  // hero physics — jump, glide (hold "uuu" / button), fast-fall, slide
  h.jumpBuf = Math.max(0, h.jumpBuf - dt);
  if (h.jumpBuf > 0 && h.y >= 0) {
    h.vy = -960; h.y = -0.01; h.state = 'jump'; h.jumpBuf = 0; h.glideT = 0;
    sfx(520, 0.12, 'square', 0.05, 1.6); burst(HERO_X, GROUND, 8, '#d8cbb4', 160);
  }
  if (h.y < 0 || h.vy < 0) {
    const gliding = h.vy > 0 && !h.slideHold && h.glideT < 1.1 && ((micOn && voice.gliding) || h.jumpHeld);
    if (gliding) {
      h.glideT += dt; h.vy = Math.min(h.vy + 600 * dt, 110);
      if (Math.random() < 0.5) parts.push({ x: HERO_X - 30, y: GROUND + h.y - 60 + rnd(-20, 20), vx: -300, vy: 0, t: 0, life: 0.3, c: '#ffffffaa', s: 2, line: 1 });
    } else h.vy += 2600 * dt;
    h.gliding = gliding;
    h.y += h.vy * dt;
    if (h.y >= 0) {
      h.y = 0; h.vy = 0; h.gliding = false;
      burst(HERO_X, GROUND, 10, '#d8cbb4', 140); sfx(140, 0.05, 'triangle', 0.04);
      if (h.slideHold) { h.state = 'slide'; h.slideT = 0; } else h.state = 'run';
    }
  }
  if (h.state === 'slide') {
    h.slideT += dt;
    if ((!h.slideHold && h.slideT > 0.45) || h.slideT > 1.8) { h.state = 'run'; h.slideHold = false; }
    if (Math.random() < 0.6) parts.push({ x: HERO_X - 20, y: GROUND - 4, vx: -rnd(60, 160), vy: -rnd(20, 80), t: 0, life: 0.35, c: '#ffd34d', s: 3 });
  }
  if (h.y === 0 && h.state === 'run' && (h.dustT -= dt) < 0) {
    h.dustT = 0.09; parts.push({ x: HERO_X - 14, y: GROUND - 2, vx: -rnd(40, 110), vy: -rnd(10, 50), t: 0, life: 0.4, c: '#cfc3ad', s: rnd(2, 4) });
  }

  // spawning (billboards are decoration: pixel SantaiWorks logo signs)
  G.nextObs -= v * dt;
  if (G.nextObs <= 0) { G.nextObs = 0; LIVE.spawnFromQueue(); }
  G.nextPick -= v * dt;
  if (G.nextPick <= 0) { LIVE.coinRow(); G.nextPick = srnd(900, 1500); }
  G.nextBoard -= v * 0.3 * dt;
  if (G.nextBoard <= 0) { G.boards.push({ x: W + 40, kind: Math.random() < 0.5 ? 'big' : 'neon' }); G.nextBoard = rnd(700, 1100); }
  for (const b of G.boards) b.x -= v * 0.3 * dt;
  G.boards = G.boards.filter((b) => b.x > -260);

  // move + collide
  const hb = heroBox();
  for (const o of G.obs) {
    o.x -= (v + (o.extra || 0)) * dt;
    if (!o.hit && !o.passed && hit(hb, shrink(o))) {
      o.hit = true;
      if (G.shield > 0 || G.turbo > 0 || (G.guard > 0 && (G.guard--, LIVE.guardUsed(), true))) { pop(G.guard >= 0 && G.shield <= 0 && G.turbo <= 0 ? 'PERISAI!' : 'KEBAL!', o.x, o.y - 10, '#7fd3ff'); o.dead = true; sfx(880, 0.06); burst(o.x + o.w / 2, o.y + o.h / 2, 14, '#7fd3ff', 260, 0); }
      else if (h.inv <= 0) {
        G.danger++; h.inv = 1.2; h.hurtT = 0.35; G.speed *= 0.88; G.cleared = 0; G.combo = 0;
        shake = 0.35; flash = 0.25; if (IS_TOUCH) navigator.vibrate?.(60);
        burst(HERO_X, GROUND - 60 + h.y, 16, '#F3EBDD', 300, 0);
        pop(NAMES[o.id] ? NAMES[o.id] + '!' : 'ADUH!', HERO_X, GROUND - 160, '#F06432', 15);
        sfx(110, 0.25, 'sawtooth', 0.07);
        LIVE.onHit(o); if (G.danger >= 3) { G.caughtT = 0.001; shake = 0.6; sfx(70, 0.6, 'sawtooth', 0.08); }
      }
    }
    if (!o.passed && o.x + o.w < hb.x) {
      o.passed = true;
      if (!o.hit) {
        G.cleared++; G.combo++; G.maxCombo = Math.max(G.maxCombo, G.combo);
        G.bonus += 5 * mult();
        // near miss: cleared by a hair
        const ob = shrink(o), gapY = Math.min(Math.abs(hb.y + hb.h - ob.y), Math.abs(ob.y + ob.h - hb.y));
        if (gapY < 22) { G.bonus += 20; pop('NYARIS! +20', HERO_X + 40, GROUND - 170, '#FFD34D', 14); sfx(1320, 0.05, 'square', 0.03, 1); }
        if (G.combo % 5 === 0) { pop(`COMBO x${mult()}!`, W / 2, 200, '#F06432', 22); jingle([[660, 0], [880, 90]]); }
        if (G.cleared >= 10 && G.danger > 0) { G.danger--; G.cleared = 0; pop('JARAK AMAN +1 ♥', HERO_X, GROUND - 190, '#7CFC9A', 15); }
      }
    }
  }
  G.obs = G.obs.filter((o) => !o.dead && o.x + o.w > -60);
  for (const p of G.picks) {
    p.x -= v * dt;
    if (!p.got && hit(hb, { x: p.x, y: p.y, w: p.w, h: p.h })) { p.got = true; applyPickup(p.id, p.x, p.y); }
  }
  G.picks = G.picks.filter((p) => !p.got && p.x + p.w > -40);
  for (const c of G.coins) {
    c.x -= v * dt;
    if (!c.got && hit(hb, { x: c.x - 16, y: c.y - 16, w: 32, h: 32 })) {
      c.got = true; G.bonus += 10 * mult(); sfx(1200 + (G.combo % 5) * 120, 0.05, 'square', 0.03, 1.2);
      burst(c.x, c.y, 6, '#FFD34D', 140, 0);
    }
  }
  G.coins = G.coins.filter((c) => !c.got && c.x > -40);
  for (const p of G.pops) p.t += dt;
  // chaser shouts, harsher the further you get
  G.shoutT -= dt;
  if (G.shoutT <= 0) { const l = bossLines(m, G.chaser); G.shout = { text: l[Math.floor(Math.random() * l.length)], t: 0 }; G.shoutT = rnd(6, 10); }
  if (G.shout && (G.shout.t += dt) > 3.5) G.shout = null;
  // friend challenge
  const sc = m + G.bonus;
  LIVE.scoreTick(sc); if (false) {
    G.beat = true; pop(`NGALAHIN ${challenge.name.toUpperCase()}!`, W / 2, 180, '#7CFC9A', 22);
    jingle([[784, 0], [988, 100], [1175, 200], [1568, 300]]); burst(HERO_X, GROUND - 80, 30, '#7CFC9A', 320, 0);
  }
  G.pops = G.pops.filter((p) => p.t < 1.3);
}

function applyPickup(id, x, y) {
  const P = PICKUPS[id];
  pop(P.label, x, y - 10, '#FFD34D', 15); jingle([[880, 0], [1175, 80], [1568, 160]]);
  burst(x + 20, y + 20, 18, pick(['#F06432', '#FFD34D', '#7fd3ff', '#F3EBDD']), 260, 0);
  if (P.fx === 'shield') G.shield = Math.max(G.shield, 4);
  if (P.fx === 'heal') G.danger = Math.max(0, G.danger - 1);
  if (P.fx === 'slow') G.slow = Math.max(G.slow, 4);
  if (P.fx === 'clear') { for (const o of G.obs) if (o.x < W) { o.dead = true; burst(o.x + o.w / 2, o.y + o.h / 2, 10, '#F3EBDD', 220, 0); } G.danger = Math.max(0, G.danger - 1); }
  if (P.fx === 'pts50') G.bonus += 50;
  if (P.fx === 'pts100') G.bonus += 100;
}

// ---------------------------------------------------------------- draw
function layer(img, factor, scale, bottomY, scroll) {
  if (!img) return;
  const tw = img.width * scale, th = img.height * scale, off = (scroll * factor) % tw;
  for (let x = -off; x < W; x += tw) ctx.drawImage(img, Math.floor(x), Math.floor(bottomY - th), Math.ceil(tw) + 1, th);
}
function drawBillboard(b) {
  const L = IMG.sw_pixel; if (!L) return;
  ctx.imageSmoothingEnabled = false;
  if (b.kind === 'big') { // rooftop billboard on the skyline
    const w = 150, h = 84, x = b.x, y = GROUND - 250;
    ctx.fillStyle = '#191919'; ctx.fillRect(x + 30, y + h, 8, 70); ctx.fillRect(x + w - 38, y + h, 8, 70);
    ctx.fillRect(x - 6, y - 6, w + 12, h + 12);
    ctx.fillStyle = '#F3EBDD'; ctx.fillRect(x, y, w, h);
    const lw = 112, lh = lw * L.height / L.width; ctx.drawImage(L, x + (w - lw) / 2, y + (h - lh) / 2 - 4, lw, lh);
    ctx.fillStyle = '#F06432'; ctx.fillRect(x, y + h - 8, w, 8);
  } else { // small hanging neon-style sign
    const w = 92, h = 52, x = b.x, y = GROUND - 330;
    ctx.fillStyle = '#191919'; ctx.fillRect(x + w / 2 - 2, y - 60, 4, 60); ctx.fillRect(x - 5, y - 5, w + 10, h + 10);
    ctx.fillStyle = '#26324a'; ctx.fillRect(x, y, w, h);
    const lw = 72, lh = lw * L.height / L.width, on = Math.floor(performance.now() / 600) % 6 !== 0;
    ctx.globalAlpha = on ? 1 : 0.35; ctx.drawImage(L, x + (w - lw) / 2, y + (h - lh) / 2, lw, lh); ctx.globalAlpha = 1;
  }
  ctx.imageSmoothingEnabled = true;
}
function drawWorld(scroll) {
  const sky = IMG['bg/bg_sky'];
  if (sky) layer(sky, 0.04, H / sky.height, H, scroll);
  layer(IMG['bg/bg_city_far'], 0.12, 0.4, GROUND - 70, scroll);
  if (G) for (const b of G.boards) drawBillboard(b);
  layer(IMG['bg/bg_office_mid'], 0.35, 0.3, GROUND - 4, scroll);
  ctx.fillStyle = 'rgba(16, 24, 44, 0.28)'; ctx.fillRect(0, 0, W, GROUND - 4);
  const g = IMG['bg/ground_tile'];
  if (g) { const ft = g.floorTop || g.height * 0.7, s = (H - (GROUND - 8)) / (g.height - ft); layer(g, 1, s, H, scroll); }
}
function drawSprite(key, x, yBottom, h, alpha = 1) {
  const img = IMG[key]; if (!img) return;
  const w = img.width * h / img.height;
  ctx.globalAlpha = alpha; ctx.drawImage(img, x - w / 2, yBottom - h, w, h); ctx.globalAlpha = 1;
}
function text(t, x, y, size = 16, color = '#F3EBDD', align = 'center') {
  ctx.font = `800 ${Math.round(size * 1.6)}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  ctx.textAlign = align; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(4, size / 3); ctx.strokeStyle = '#191919';
  ctx.strokeText(t, x, y); ctx.fillStyle = color; ctx.fillText(t, x, y);
}
// balon omongan pengejar, ujungnya di kiri bawah
function speech(sh, cx, by, k = 1, fs = 15, img = null) {
  ctx.font = `700 ${fs}px "DM Sans", sans-serif`; const bh = fs + 17, pad = img ? bh : 0, tw = ctx.measureText(sh).width + 22 + pad;
  const bx = Math.max(8, Math.min(W - tw - 8, cx - 20));
  ctx.save(); ctx.translate(bx, by); ctx.scale(k, k);
  ctx.fillStyle = '#191919'; ctx.fillRect(4, 4, tw, bh); ctx.fillStyle = '#F3EBDD'; ctx.fillRect(0, 0, tw, bh);
  ctx.strokeStyle = '#191919'; ctx.lineWidth = 3; ctx.strokeRect(0, 0, tw, bh);
  ctx.beginPath(); ctx.moveTo(18, bh); ctx.lineTo(30, bh); ctx.lineTo(16, bh + 14); ctx.closePath(); ctx.fillStyle = '#F3EBDD'; ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#191919'; ctx.textAlign = 'left'; ctx.fillText(sh, 11 + pad, bh / 2 + fs * 0.35);
  if (img) { const r = bh / 2 - 5; ctx.beginPath(); ctx.arc(6 + r, bh / 2, r, 0, 7); ctx.save(); ctx.clip(); ctx.drawImage(img, 6, bh / 2 - r, r * 2, r * 2); ctx.restore(); ctx.lineWidth = 2; ctx.stroke(); }
  ctx.restore();
}
function drawParts(dt) {
  for (const p of parts) {
    p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; if (!p.line) p.vy += 600 * dt;
    ctx.globalAlpha = Math.max(0, 1 - p.t / p.life); ctx.fillStyle = p.c;
    if (p.line) ctx.fillRect(p.x, p.y, 26, 2); else ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
  }
  ctx.globalAlpha = 1;
  for (let i = parts.length - 1; i >= 0; i--) if (parts[i].t > parts[i].life) parts.splice(i, 1);
}

function draw(now, dt) {
  ctx.save();
  if (shake > 0) { const k = shake * 18; ctx.translate(rnd(-k, k), rnd(-k, k)); }
  drawWorld(G ? G.scroll : now * 0.12);
  if (!G) { // title backdrop: hero runs across, boss right behind
    const span = W + 420, x = ((now * 0.22) % span) - 160;
    drawSprite(ANIM.run[Math.floor(now / 90) % 6], x, GROUND - 10, 104);
    drawSprite(ANIM.boss[Math.floor(now / 110) % 4], x - 190, GROUND - 10, 150);
    drawParts(dt); ctx.restore(); return;
  }
  const h = G.hero;
  for (const c of G.coins) drawSprite(ANIM.coin[Math.floor(now / 80) % 6], c.x, c.y + 15, 30);
  for (const p of G.picks) {
    const b = Math.sin(now / 200 + p.bob) * 5;
    ctx.fillStyle = 'rgba(255,211,77,.35)'; ctx.beginPath(); ctx.arc(p.x + p.w / 2, p.y + p.h / 2 + b, p.h * 0.75, 0, 7); ctx.fill();
    ctx.drawImage(p.img, p.x, p.y + b, p.w, p.h);
  }
  for (const o of G.obs) {
    if (o.kind === 'air') {
      ctx.strokeStyle = '#222'; ctx.lineWidth = 3; ctx.beginPath();
      ctx.moveTo(o.x + o.w * 0.3, 0); ctx.lineTo(o.x + o.w * 0.3, o.y + 6);
      ctx.moveTo(o.x + o.w * 0.7, 0); ctx.lineTo(o.x + o.w * 0.7, o.y + 6); ctx.stroke();
    }
    if (o.kind === 'proj') {
      if (o.x > W - 10) { if (Math.floor(now / 120) % 2) text(o.high ? '! JOSJIS' : '! HIHUUU', W - 70, o.y + o.h / 2 + 8, 13, '#F06432'); continue; }
      ctx.save(); ctx.translate(o.x + o.w / 2, o.y + o.h / 2); ctx.rotate(Math.sin(now / 90) * 0.25);
      ctx.drawImage(o.img, -o.w / 2, -o.h / 2, o.w, o.h); ctx.restore();
    } else ctx.drawImage(o.img, o.x, o.y, o.w, o.h);
    if (o.x < W - 40 && o.x > 260 && NAMES[o.id] && !o.hit)
      text(NAMES[o.id], o.x + o.w / 2, (o.kind === 'air' ? o.y + o.h + 22 : o.y - 10), 9);
    if (o.from && !o.hit && o.x < W + 10) text('\u{1F339} ' + o.from, o.x + o.w / 2, (o.kind === 'air' ? o.y + o.h + 44 : o.y - 32), 11, '#FF6B8B');
  }

  // chaser
  const ck = G.chaser === 'boss' ? 'boss' : 'gossip';
  let cx = 40 + G.danger * 50 + Math.sin(now / 300) * 6;
  if (G.caughtT) cx += Math.min(1, G.caughtT * 2) * 80;
  // penonton yang komen / join jadi pengejar (live.js); kalau belum ada yang ikut, bos yang ngejar
  if (!(LIVE.drawCrowd && LIVE.drawCrowd(now, cx))) {
    if (G.caughtT && G.chaser === 'boss') drawSprite('chasers/micromanager_boss_angry', cx, GROUND, 160);
    else drawSprite(ANIM[ck][Math.floor(now / 110) % 4], cx, GROUND, 150);
    if (LIVE.bossName) text('BOS ' + LIVE.bossName, cx, GROUND - 178, 11, '#FF6B8B');
    if (G.shout && !G.caughtT) speech(G.shout.text, cx, GROUND - 215, Math.min(1, G.shout.t * 8));
  }
  if (G.danger >= 2 && !G.caughtT && Math.floor(now / 250) % 2) text('!!', cx + 40, GROUND - 165, 18, '#F06432');

  // hero
  const blink = h.inv > 0 && Math.floor(now / 80) % 2, hy = GROUND + h.y;
  if (G.turbo > 0) for (let i = 0; i < 3; i++) parts.push({ x: HERO_X - 40, y: hy - 20 - Math.random() * 70, vx: -600, vy: 0, t: 0, life: 0.25, c: '#FFD34D', s: 2, line: 1 });
  if (G.shield > 0 || G.guard > 0 || G.turbo > 0) {
    ctx.save(); ctx.globalAlpha = 0.3 + 0.12 * Math.sin(now / 80); ctx.fillStyle = '#7fd3ff';
    ctx.beginPath(); ctx.ellipse(HERO_X, hy - 52, 54, 64, 0, 0, 7); ctx.fill(); ctx.restore();
  }
  if (!blink) {
    if (G.caughtT || h.hurtT > 0) drawSprite('hero/hero_hurt', HERO_X, hy, 104);
    else if (h.state === 'slide') drawSprite(ANIM.slide[Math.floor(now / 120) % 2], HERO_X, hy, 68);
    else if (h.y < 0) {
      ctx.save(); if (h.gliding) { ctx.translate(HERO_X, hy - 50); ctx.rotate(Math.sin(now / 90) * 0.08); ctx.translate(-HERO_X, -(hy - 50)); }
      drawSprite(ANIM.jump[h.vy < -300 ? 0 : h.vy < 300 ? 1 : 2], HERO_X, hy, 104); ctx.restore();
      if (h.gliding) text('UUUU~', HERO_X + 70, hy - 90, 13, '#7fd3ff');
    } else drawSprite(ANIM.run[Math.floor(G.t * 60 / (6 * 330 / G.speed)) % 6], HERO_X, hy, 104);
  }
  drawParts(dt);
  if (wordPop && wordPop.t < 0.7) {
    const s = 1 + Math.max(0, 0.25 - wordPop.t) * 2;
    text(wordPop.text, HERO_X + 70, hy - 125 - wordPop.t * 30, 17 * s, wordPop.text === 'JOSJIS!' ? '#7fd3ff' : wordPop.text === 'HIHUUU!' ? '#FFD34D' : '#cccccc');
  }
  for (const p of G.pops) text(p.text, p.x, p.y - p.t * 40, p.size * (p.t < 0.12 ? 1.3 : 1), p.color);
  ctx.restore();

  // flash + speed vignette
  if (flash > 0) { ctx.fillStyle = `rgba(240,100,50,${flash * 1.4})`; ctx.fillRect(0, 0, W, H); }

  // HUD
  const score = Math.floor(G.dist / 10) + G.bonus;
  text(score + ' M', W - 20, 44, 22, '#F3EBDD', 'right');
  text('REKOR ' + best, W - 20, 70, 10, '#FFD34D', 'right');
  if (LIVE.cfg.target) text('TARGET ' + Number(LIVE.cfg.target).toLocaleString('id-ID') + ' M', W - 20, 94, 10, '#7CFC9A', 'right');
  for (let i = 0; i < 3; i++) { const k = i < 3 - G.danger ? 'ui/ui_01' : 'ui/ui_02'; if (IMG[k]) ctx.drawImage(IMG[k], 20 + i * 40, 18, 34, 31); }
  if (G.combo >= 3) text(`COMBO ${G.combo}  x${mult()}`, 20, 78, 11, G.combo >= 5 ? '#F06432' : '#F3EBDD', 'left');
  let yy = 100;
  if (G.shield > 0) { text('KEBAL ' + G.shield.toFixed(1), 20, yy, 10, '#7fd3ff', 'left'); yy += 20; }
  if (G.guard > 0) { text('🛡 PERISAI x' + G.guard, 20, yy, 10, '#7fd3ff', 'left'); yy += 20; }
  if (G.turbo > 0) { text('🚀 TURBO ' + G.turbo.toFixed(1), 20, yy, 10, '#FFD34D', 'left'); yy += 20; }
  if (G.slow > 0) text('SLOW-MO ' + G.slow.toFixed(1), 20, yy, 10, '#FFD34D', 'left');
  if (isDaily()) text('📅 TANTANGAN HARIAN', W / 2, 30, 10, '#FFD34D');
  if (challenge) {
    const left = challenge.score - score;
    text(G.beat ? `🎯 ${challenge.name} KALAH! ✔` : `🎯 ${challenge.name}: kurang ${left} m`, W / 2, isDaily() ? 54 : 30, 10, G.beat ? '#7CFC9A' : '#F3EBDD');
  }
  text(muted ? '🔇' : '🔊', W - 22, 120, 10, '#F3EBDD', 'right'); // di bawah tulisan TARGET
  if (micOn) {
    const lv = Math.max(0, Math.min(1, (20 * Math.log10(voice.level + 1e-6) + 60) / 60));
    const th = Math.max(0, Math.min(1, (20 * Math.log10(voice.onThresh) + 60) / 60));
    ctx.fillStyle = '#191919'; ctx.fillRect(18, H - 34, 164, 18);
    ctx.fillStyle = { i: '#FFD34D', u: '#7fd3ff', o: '#F06432', s: '#7CFC9A' }[voice.frameVowel] || '#888';
    ctx.fillRect(20, H - 32, 160 * lv, 14);
    ctx.fillStyle = '#F3EBDD'; ctx.fillRect(20 + 160 * th, H - 36, 3, 22);
    text('HIHUUU = LOMPAT · JOSJIS / SSSTT = NUNDUK', 190, H - 19, 9, '#F3EBDD', 'left');
    const lh = voice.lastHeard; // "kedengeran: …" for 1.6 s after a word that did nothing
    if (lh && !lh.action && performance.now() - lh.at < 1600) text(`kedengeran: ${heardLabel(lh.seq)}`, 20, H - 44, 9, '#cccccc', 'left');
  }
  if (IS_TOUCH && G.t < 6) { // thumb guide for the first seconds
    ctx.globalAlpha = 0.5 * Math.min(1, 6 - G.t);
    text('◀ TAP KIRI: NUNDUK', 30, H - 60, 12, '#7fd3ff', 'left');
    text('TAP KANAN: LOMPAT ▶', W - 30, H - 60, 12, '#FFD34D', 'right');
    ctx.globalAlpha = 1;
  }
  if (mode === 'count') {
    const n = Math.ceil(countT - 0.2), label = n > 0 ? String(n) : 'KABUR!';
    const k = 1 + ((countT - 0.2) % 1) * 0.6;
    ctx.fillStyle = 'rgba(25,25,25,.35)'; ctx.fillRect(0, 0, W, H);
    text(label, W / 2, H / 2 + 20, 48 * k, n > 0 ? '#F3EBDD' : '#F06432');
    text('MAWAR = RINTANGAN, GIFT LAIN = BANTUAN', W / 2, H / 2 + 80, 13);
  }
}


// ---------------------------------------------------------------- loop
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (wordPop) wordPop.t += dt;
  shake = Math.max(0, shake - dt); flash = Math.max(0, flash - dt);
  if (mode === 'count') { countT -= dt; if (countT <= 0.2 - 0.6) mode = 'play'; }
  if (mode === 'play') update(dt);
  if (G) LIVE.frame(dt);
  if (G) draw(now, dt);
  requestAnimationFrame(loop);
}
