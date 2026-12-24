// Awas Ada Bos! LIVE — pengendali: event TikTok (lewat live-engine) -> efek di game.
// Maskot lari otomatis (autopilot). Rintangan cuma datang dari gift penonton, gift lain membantu.
// Aturan gift diambil dari skenario (scene.gameRules), lihat scenarios/runner.json.

const DEFAULT_RULES = {
  tiers: [
    { label: 'Rintangan', icon: '🌹', match: { gift: ['rose', 'mawar'] }, effect: 'obstacle', n: 1, bad: true },
    { label: 'Perisai', icon: '🛡️', match: { min: 1, max: 9 }, effect: 'guard', bad: false },
    { label: 'Turbo', icon: '🚀', match: { min: 10, max: 29 }, effect: 'turbo', sec: 5, bad: false },
    { label: 'Rentetan rintangan', icon: '🔥', match: { min: 30, max: 99 }, effect: 'obstacle', n: 3, bad: true },
    { label: 'Ledakkan rintangan + bos mundur', icon: '💥', match: { min: 100, max: 499 }, effect: 'clear', bad: false },
    { label: 'Kebal + hujan koin', icon: '👻', match: { min: 500 }, effect: 'ghost', sec: 15, bad: false },
  ],
  likeEvery: 200, // tiap sekian tap layar = hujan koin
  reviveSec: 10, // waktu kirim gift buat hidupin lagi
  resultSec: 8, // layar hasil sebelum run baru
  dodge: 0.7, // peluang autopilot ngehindar rintangan yang jaraknya lega
  maxSpeed: 560,
  maxQueue: 12,
  target: 999999999, // target jarak (m), tampil di pojok kanan atas
};

// $ (getElementById) sudah ada di game-core.js: dua skrip ini berbagi ruang nama global
const escHtml = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let rules = DEFAULT_RULES;
const queue = []; // rintangan dari gift yang nunggu dimunculin: { from }
const board = { bad: new Map(), good: new Map() }; // nama -> koin (sesi live ini)
const runHelp = new Map(); // nama -> koin bantuan di run ini (buat kredit rekor)
let likeAcc = 0;
let revive = null; // { left } saat tertangkap
let resultT = 0;
let recordShown = false;
let hihuAt = 0;

const LIVE = {
  get cfg() { return rules; },
  bossName: '',

  // ---- dipanggil dari game-core.js ----
  tick(dt, v) { autopilot(v); },
  frame(dt) {
    crowdTick(dt);
    if (resultT > 0 && (resultT -= dt) <= 0) startRun();
    if (revive) {
      revive.left -= dt;
      $('revive-n').textContent = Math.max(0, Math.ceil(revive.left));
      if (revive.left <= 0) endRun();
    }
  },
  spawnFromQueue() {
    if (!queue.length) return;
    const ahead = G.obs.filter((o) => o.x > HERO_X).length;
    if (ahead >= 3) return; // layar penuh: tunggu
    const q = queue.shift();
    spawnObstacle();
    const o = G.obs[G.obs.length - 1];
    o.from = q.from;
    o.fair = q.gap; // dari rentetan: jarak rapat
    G.nextObs = q.gap ? 260 : 380; // jarak minimal ke rintangan berikutnya (px)
    updateQueue();
  },
  coinRow() {
    if (!G || G.caughtT) return;
    const y = GROUND - 40 - Math.random() * 30;
    for (let i = 0; i < 5; i++) G.coins.push({ x: W + 40 + i * 46, y });
  },
  guardUsed() { sfx(880, 0.08); },
  onHit(o) { play('hit'); if (o.from) feed(`💢 Maskot kena rintangan dari ${o.from}!`, 'bad'); },
  caughtTick() {
    if (revive || mode !== 'play' || G.caughtT < 1.2) return;
    revive = { left: rules.reviveSec };
    $('revive').classList.add('on');
    play('caught');
    bgmLevel(0.35);
  },
  scoreTick(sc) {
    if (!recordShown && best > 0 && sc > best) {
      recordShown = true;
      pop('REKOR BARU!', W / 2, 170, '#7CFC9A', 26);
      play('record');
      burst(HERO_X, GROUND - 80, 40, '#7CFC9A', 340, 0);
      flashBanner('🏆 REKOR BARU!', topOf(runHelp)[0] ? `makasih ${topOf(runHelp)[0][0]}` : 'gas terus!');
    }
  },
};
window.LIVE = LIVE;

// ---------------------------------------------------------------- musik latar & efek suara (audio/*.mp3, dibuat pakai ElevenLabs)
// BGM diputar berulang tanpa jeda (AudioBuffer loop). Volume diatur dari skenario: scene.gameRules.bgmVolume / sfxVolume (0..1).
// Ikut tombol mute game (variabel muted di game-core.js).
const SND = {};
const SND_FILES = ['bgm', 'caught', 'hit', 'join', 'trap', 'boom', 'revive', 'turbo', 'record'];
let bgmNode = null, bgmGain = null;
const lastPlay = {};
function audioCtx() {
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  if (actx.state === 'suspended') actx.resume().catch(() => {});
  return actx;
}
async function loadSounds() {
  const ctx = audioCtx();
  await Promise.all(SND_FILES.map(async (k) => {
    try {
      const buf = await (await fetch(`audio/${k}.mp3`)).arrayBuffer();
      SND[k] = await ctx.decodeAudioData(buf);
    } catch { console.warn('[catchme] suara gagal dimuat:', k); }
  }));
  startBgm();
}
function play(k, vol = 1) {
  if (muted || !SND[k]) return;
  const now = performance.now();
  if (now - (lastPlay[k] || 0) < 250) return; // jangan numpuk kalau event datang beruntun
  lastPlay[k] = now;
  const ctx = audioCtx();
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = SND[k];
  g.gain.value = (rules.sfxVolume ?? 0.8) * vol;
  src.connect(g).connect(ctx.destination);
  src.start();
}
function startBgm() {
  if (muted || bgmNode || !SND.bgm) return;
  const ctx = audioCtx();
  bgmGain = ctx.createGain();
  bgmGain.gain.value = rules.bgmVolume ?? 0.35;
  bgmNode = ctx.createBufferSource();
  bgmNode.buffer = SND.bgm;
  bgmNode.loop = true;
  bgmNode.connect(bgmGain).connect(ctx.destination);
  bgmNode.start();
}
// musik dipelanin pas ketangkep / layar hasil, normal lagi pas lari
function bgmLevel(k) {
  if (!bgmGain) return;
  const ctx = audioCtx();
  bgmGain.gain.setTargetAtTime((rules.bgmVolume ?? 0.35) * k, ctx.currentTime, 0.3);
}
// OBS biasanya boleh autoplay; browser biasa butuh klik dulu
addEventListener('pointerdown', () => { audioCtx(); startBgm(); });
setInterval(() => { if (actx?.state === 'suspended') actx.resume().catch(() => {}); }, 3000);

// ---------------------------------------------------------------- pengejar = penonton
// Yang komen langsung jadi pengejar paling depan (komennya jadi balon omongan),
// yang join ikut lari di belakang. Kalau belum ada yang ikut, bos bawaan yang ngejar (game-core.js).
const crowd = []; // { key, name, img, at, ttl, off, seed, shout, shoutT }, [0] = paling depan
const CROWD_MAX = 6;
const JOIN_LINES = ['Tungguin!', 'Jangan kabur!', 'Aku ikut ngejar!', 'Sini kamu!'];
function chaser({ uid, name, avatar }, front) {
  const key = uid || name;
  let c = crowd.find((x) => x.key === key);
  if (c) crowd.splice(crowd.indexOf(c), 1);
  else {
    c = { key, img: null, off: -160, seed: Math.random() * 1000, shout: '', shoutT: 9 };
    if (avatar) {
      const im = new Image();
      im.referrerPolicy = 'no-referrer'; // CDN TikTok kadang nolak kalau ada referer
      im.onload = () => { c.img = im; };
      im.onerror = () => console.warn('[catchme] foto profil gagal dimuat', name);
      im.src = avatar;
    }
  }
  c.name = name;
  c.at = performance.now();
  c.ttl = front ? 45 : 25; // detik sampai capek & berhenti ngejar
  if (front || !crowd.length) crowd.unshift(c);
  else crowd.push(c);
  while (crowd.length > CROWD_MAX) {
    // buang yang paling lama diam (selain yang paling depan)
    let old = 1;
    for (let i = 2; i < crowd.length; i++) if (crowd[i].at < crowd[old].at) old = i;
    if (crowd[old] === c && front) old = crowd.length - 1;
    crowd.splice(old, 1);
  }
  return c;
}
function onCrowdChat(m) {
  if (!G) return;
  if (!crowd.some((x) => x.key === (m.uid || m.name))) play('join', 0.7);
  const c = chaser(m, true);
  c.shout = String(m.text || '').slice(0, 42);
  c.shoutT = 0;
}
function onCrowdJoin(m) {
  if (!G) return;
  const fresh = !crowd.some((x) => x.key === (m.uid || m.name));
  const c = chaser(m, false);
  if (fresh) play('join', 0.7);
  if (crowd.length === 1) { c.shout = JOIN_LINES[Math.floor(Math.random() * JOIN_LINES.length)]; c.shoutT = 0; }
}
function crowdTick(dt) {
  const now = performance.now();
  for (let i = crowd.length - 1; i >= 0; i--) {
    const c = crowd[i];
    c.off += (0 - c.off) * Math.min(1, dt * 1.5);
    c.shoutT += dt;
    if (!G?.caughtT && now - c.at > c.ttl * 1000) crowd.splice(i, 1);
  }
}
function drawCrowd(now, baseX) {
  if (!crowd.length) return false;
  const gap = 40;
  const lead = Math.min(baseX + Math.min(crowd.length - 1, 3) * 30, HERO_X - 100); // jangan nimpa maskot
  const xOf = (i) => lead - i * gap + crowd[i].off + Math.sin(now / 260 + crowd[i].seed) * 5;
  for (let i = crowd.length - 1; i >= 0; i--) {
    const c = crowd[i];
    const x = xOf(i);
    if (x < -50) continue;
    const front = i === 0;
    const h = front ? 140 : 112;
    drawSprite(ANIM.gossip[Math.floor((now + c.seed) / 110) % 4], x, GROUND, h, front ? 1 : 0.9);
    // foto profil penonton di atas kepala
    const r = front ? 26 : 19;
    const ay = GROUND - h - r - 4 - (front ? 0 : (i % 2) * 26);
    ctx.save();
    ctx.beginPath(); ctx.arc(x, ay, r, 0, 7);
    ctx.fillStyle = front ? '#FFD34D' : '#F3EBDD'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#191919'; ctx.stroke();
    if (c.img) { ctx.clip(); ctx.drawImage(c.img, x - r, ay - r, r * 2, r * 2); }
    ctx.restore();
    if (!c.img) text(String(c.name).slice(0, 1).toUpperCase(), x, ay + r * 0.45, r * 0.7, '#191919');
    if (front) text(c.name, x, ay - r - 8, 13, '#FFD34D'); // nama cuma yang paling depan, biar nggak numpuk
  }
  if (!G.caughtT) {
    const i = crowd.findIndex((c) => c.shout && c.shoutT < 3.5);
    if (i >= 0) speech(i ? `${crowd[i].name}: ${crowd[i].shout}` : crowd[i].shout, xOf(i), GROUND - 272, Math.min(1, crowd[i].shoutT * 8), 20, crowd[i].img);
  }
  return true;
}
LIVE.drawCrowd = drawCrowd;
LIVE.hasCrowd = () => crowd.length > 0;

// ---------------------------------------------------------------- autopilot
// Komen TikTok telat beberapa detik, jadi penonton nggak bisa ngendaliin langsung:
// maskot ngehindar sendiri, peluangnya turun kalau rintangan rapat / lari makin kencang.
function autopilot(v) {
  if (!G || G.caughtT) return;
  const h = G.hero;
  const front = HERO_X + 22;
  for (const o of G.obs) {
    if (o.passed || o.hit) continue;
    const rel = v + (o.extra || 0);
    const lead = o.x + o.w * 0.18 - front;
    if (o.plan == null && lead < rel * 0.6) {
      const crowd = G.obs.filter((x) => x !== o && !x.passed && Math.abs(x.x - o.x) < 320).length;
      const speedPenalty = Math.max(0, (G.speed - 380) / 900);
      const chance = Math.max(0.12, rules.dodge - crowd * 0.18 - speedPenalty - (o.fair ? 0.1 : 0));
      o.plan = Math.random() < chance;
      o.act = o.kind === 'air' || (o.kind === 'proj' && o.high) ? 'slide' : 'jump';
    }
    if (!o.plan) continue;
    if (o.act === 'jump' && lead < rel * 0.09 && lead > -o.w && h.y >= 0 && h.state !== 'slide') { doJump(); releaseJump(); o.done = true; }
    if (o.act === 'slide' && lead < rel * 0.16 && !o.sliding) { o.sliding = true; doSlide(true); }
  }
  // lepas nunduk setelah rintangan atas lewat
  if (h.slideHold && !G.obs.some((o) => o.sliding && !o.passed && o.x + o.w > HERO_X - 40)) doSlide(false);
}

// ---------------------------------------------------------------- run
function startRun() {
  bgmLevel(1);
  $('result').classList.remove('on');
  $('revive').classList.remove('on');
  revive = null;
  resultT = 0;
  recordShown = false;
  runHelp.clear();
  queue.length = 0;
  updateQueue();
  newGame();
  mode = 'count';
  countT = 3.2;
  jingle([[523, 0], [523, 1000], [523, 2000], [1046, 3000]]);
}

function endRun() {
  revive = null;
  $('revive').classList.remove('on');
  mode = 'over';
  overAt = performance.now();
  const score = Math.floor(G.dist / 10) + G.bonus;
  const isBest = score > best;
  if (isBest) { best = score; localStorage.setItem('kdb_live_best', best); play('record'); }
  bgmLevel(0.35);
  const lines = bossLines(Math.floor(G.dist / 10), G.chaser);
  $('r-title').textContent = crowd[0] ? `KETANGKEP ${crowd[0].name}!` : G.chaser === 'boss' ? 'KETANGKEP BOS!' : 'KENA SPILL!';
  $('r-msg').textContent = `"${lines[Math.floor(Math.random() * lines.length)]}"`;
  $('r-score').textContent = `${score} M`;
  $('r-best').textContent = (isBest ? '★ REKOR BARU! ★' : `Rekor: ${best} m`) + (rules.target ? ` · Target ${Number(rules.target).toLocaleString('id-ID')} m` : '');
  const hero = topOf(runHelp)[0];
  $('r-hero').textContent = hero ? `Penyelamat run ini: ${hero[0]}` : '';
  $('result').classList.add('on');
  resultT = rules.resultSec;
}

function doRevive(name) {
  revive = null;
  $('revive').classList.remove('on');
  G.caughtT = 0;
  G.danger = 0;
  G.hero.inv = 2;
  G.hero.hurtT = 0;
  G.shield = Math.max(G.shield, 3);
  for (const o of G.obs) o.dead = true;
  pop('HIDUP LAGI!', W / 2, 170, '#7CFC9A', 24);
  play('revive');
  bgmLevel(1);
  burst(HERO_X, GROUND - 60, 40, '#7CFC9A', 320, 0);
  flashBanner('💚 HIDUP LAGI!', `makasih ${name}`);
}

// ---------------------------------------------------------------- gift / like / komen
function matchTier(gift, coins) {
  const g = String(gift || '').toLowerCase();
  return rules.tiers.find((t) => {
    const m = t.match || {};
    if (m.gift) return [].concat(m.gift).some((x) => g.includes(String(x).toLowerCase()));
    return coins >= (m.min ?? 0) && coins <= (m.max ?? Infinity);
  });
}

function onGift({ name, gift, coins, count }) {
  if (!G) return;
  count = Math.max(1, Math.min(count || 1, 50));
  coins = Math.max(1, coins || 1);
  if (revive) { // lagi tertangkap: gift apa aja = hidup lagi
    addBoard('good', name, coins * count);
    runHelp.set(name, (runHelp.get(name) || 0) + coins * count);
    feed(`💚 ${name} hidupin maskot lagi!`, 'good');
    renderBoards();
    return doRevive(name);
  }
  if (mode !== 'play' && mode !== 'count') return;
  const t = matchTier(gift, coins);
  if (!t) return;
  addBoard(t.bad ? 'bad' : 'good', name, coins * count);
  if (!t.bad) runHelp.set(name, (runHelp.get(name) || 0) + coins * count);
  const x = count > 1 ? ` x${count}` : '';
  if (t.effect === 'obstacle') {
    const n = Math.min((t.n || 1) * count, rules.maxQueue - queue.length);
    for (let i = 0; i < n; i++) queue.push({ from: name, gap: (t.n || 1) > 1 });
    updateQueue();
    feed(`${t.icon} ${name} kirim ${t.label.toLowerCase()}${x}!`, 'bad');
    play('trap');
  } else if (t.effect === 'guard') {
    G.guard = Math.min(5, G.guard + count);
    feed(`${t.icon} ${name} kasih perisai${x}`, 'good');
    jingle([[660, 0], [880, 80]]);
  } else if (t.effect === 'turbo') {
    G.turbo = Math.min(30, G.turbo + (t.sec || 5) * count);
    feed(`${t.icon} ${name} kasih TURBO${x}!`, 'good');
    pop('TURBO!', HERO_X + 60, GROUND - 170, '#FFD34D', 20);
    play('turbo');
  } else if (t.effect === 'clear') {
    for (const o of G.obs) if (o.x < W + 300) { o.dead = true; burst(o.x + o.w / 2, o.y + o.h / 2, 14, '#F3EBDD', 260, 0); }
    queue.length = 0;
    updateQueue();
    G.danger = 0;
    for (const c of crowd) c.off = -220; // pengejar kepental ke belakang
    shake = 0.3;
    feed(`${t.icon} ${name} ledakin semua rintangan, pengejar mundur!`, 'good');
    flashBanner('💥 BOOM!', `${name} nyelametin maskot`);
    play('boom');
  } else if (t.effect === 'ghost') {
    G.shield = Math.max(G.shield, (t.sec || 15) * count);
    G.danger = 0;
    coinRain(3);
    feed(`${t.icon} ${name} bikin maskot KEBAL!`, 'good');
    flashBanner('👻 KEBAL!', `makasih ${name}`);
    play('revive');
  }
  renderBoards();
}

function onLike(count) {
  likeAcc += count || 1;
  const every = rules.likeEvery || 200;
  while (likeAcc >= every) {
    likeAcc -= every;
    coinRain(1);
    feed('❤️ Tap layar tembus! Hujan koin!', 'good');
  }
  $('like-bar').style.width = `${(likeAcc / every) * 100}%`;
}

function coinRain(rows) {
  if (!G || G.caughtT) return;
  for (let r = 0; r < rows; r++) {
    const y = GROUND - 40 - r * 10;
    for (let i = 0; i < 10; i++) G.coins.push({ x: W + 40 + r * 520 + i * 46, y });
  }
  jingle([[1046, 0], [1318, 70], [1568, 140]]);
}

function onHihu(name) {
  if (!G || mode !== 'play' || G.caughtT) return;
  if (performance.now() - hihuAt < 900) return;
  // cuma gaya: lompat kalau aman (nggak ada rintangan dekat), biar nggak bikin celaka
  if (G.obs.some((o) => !o.passed && o.x - HERO_X < 520 && o.x > HERO_X - 60)) return;
  hihuAt = performance.now();
  wordPop = { text: `HIHUUU! ${name}`, t: 0 };
  doJump();
  setTimeout(releaseJump, 250);
}

// ---------------------------------------------------------------- tampilan
function addBoard(side, name, coins) {
  const m = board[side];
  m.set(name, (m.get(name) || 0) + coins);
  if (m.size > 300) m.delete(m.keys().next().value);
  LIVE.bossName = topOf(board.bad)[0]?.[0] || '';
}
function topOf(m) { return [...m.entries()].sort((a, b) => b[1] - a[1]); }
function renderBoards() {
  for (const side of ['bad', 'good']) {
    const top = topOf(board[side]).slice(0, 3);
    $(`b-${side}`).innerHTML = top.length
      ? top.map(([n, c], i) => `<li><b>${i + 1}</b><span>${escHtml(n)}</span><i>${c}</i></li>`).join('')
      : '<li class="empty">belum ada</li>';
  }
}
function updateQueue() {
  $('queue').textContent = queue.length ? `🌹 ${queue.length} rintangan nunggu` : '';
}
function feed(text, kind) {
  const li = document.createElement('li');
  li.textContent = text;
  const ul = $(kind === 'bad' ? 'feed-bad' : 'feed-good'); // jegal di kiri, bantuan di kanan
  ul.prepend(li);
  while (ul.children.length > 4) ul.lastChild.remove();
  setTimeout(() => li.classList.add('old'), 6000);
}
let bannerT = null;
function flashBanner(big, small) {
  $('banner-big').textContent = big;
  $('banner-small').textContent = small;
  $('banner').classList.add('on');
  clearTimeout(bannerT);
  bannerT = setTimeout(() => $('banner').classList.remove('on'), 2600);
}
function renderLegend() {
  const item = (icon, price, label) => `<li><span>${icon}</span><b>${escHtml(price)}</b><em>${escHtml(label)}</em></li>`;
  const row = (t) => {
    const m = t.match || {};
    const price = m.gift ? 'Mawar' : m.max != null ? `${m.min}–${m.max} koin` : `${m.min}+ koin`;
    return item(t.icon, price, t.label);
  };
  // hambatan di kiri, buff di kanan
  $('legend-bad').innerHTML = rules.tiers.filter((t) => t.bad).map(row).join('');
  // tap layar udah ada panelnya sendiri di bawah, nggak diulang di sini (biar daftar gift nggak kepanjangan di HP)
  $('legend-good').innerHTML = rules.tiers.filter((t) => !t.bad).map(row).join('');
  $('revive-sec').textContent = rules.reviveSec;
}

// ---------------------------------------------------------------- koneksi ke live-engine
function connect() {
  const ws = new WebSocket(`ws://${location.host}/ws?role=game`);
  ws.onmessage = (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.type === 'state') {
      const r = m.scenario?.scene?.gameRules;
      if (r && JSON.stringify(r) !== JSON.stringify(rules._src)) {
        rules = { ...DEFAULT_RULES, ...r, _src: r };
        renderLegend();
      }
    } else if (m.type === 'game') {
      if (m.kind === 'gift') onGift(m);
      else if (m.kind === 'like') onLike(m.count);
      else if (m.kind === 'hihu') onHihu(m.name);
      else if (m.kind === 'chat') onCrowdChat(m);
      else if (m.kind === 'join') onCrowdJoin(m);
      else if (m.kind === 'follow') feed(`➕ ${m.name} follow, makasih!`, 'good');
      else if (m.kind === 'share') feed(`📣 ${m.name} share live, makasih!`, 'good');
    }
  };
  ws.onclose = () => setTimeout(connect, 2000);
}

// tes lokal tanpa TikTok: panggil __runner.gift('Budi', 'Rose', 1) dari console
window.__runner = {
  gift: (name, gift, coins, count = 1) => onGift({ name, gift, coins, count }),
  like: (n) => onLike(n),
  hihu: (name) => onHihu(name),
  chat: (name, text, avatar) => onCrowdChat({ uid: name, name, text, avatar }),
  join: (name, avatar) => onCrowdJoin({ uid: name, name, avatar }),
  get crowd() { return crowd.map((c) => c.name); },
  get G() { return G; },
  get mode() { return mode; },
  get revive() { return revive; },
  get queue() { return queue.length; },
};

// wajib portrait: halaman didesain 540x960, diskalakan pas ke layar (OBS 1080x1920 = 2x).
function fitPortrait() {
  const k = Math.min(innerWidth / 540, innerHeight / 960);
  document.getElementById('app').style.setProperty('--k', k);
}
addEventListener('resize', fitPortrait);
fitPortrait();

renderLegend();
renderBoards();
connect();
loadAll().then(() => { startRun(); requestAnimationFrame(loop); });
loadSounds();
