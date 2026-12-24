// Halaman arena Battle Tim: nerima komen/like/gift dari live-engine, ngitung lewat battle-core, nampilin fighter mrnc.
import { createBattle } from './battle-core.js';
import { createCommentator } from './commentator.js';

const $ = (s) => document.querySelector(s);
const FIGHTERS = ['mrnc', 'abah', 'jaka', 'nona', 'dino', 'ollie', 'buldoz', 'kurir', 'robox', 'bored'];
const STAGES = ['garage', 'rooftop', 'skatepark'];
const SCALE = 2.1; // ukuran sprite di arena

let cfg = {};
let cfgKey = '';
let skew = 0; // dipakai __battle.skip() buat tes: majuin jam
const clock = () => Date.now() + skew;
// jumlah menang disimpan di browser (OBS ingat), jadi refresh overlay nggak bikin angka balik ke 0
const WINS_KEY = 'battle-wins';
const loadWins = () => { try { return JSON.parse(localStorage.getItem(WINS_KEY)) || {}; } catch { return {}; } };
const saveWins = () => { try { localStorage.setItem(WINS_KEY, JSON.stringify(battle.allWins())); } catch {} };
let battle = createBattle(cfg, { now: clock, wins: loadWins() });
let joined = new Map(); // uid -> tim (ronde ini), buat feed "gabung"
const frames = {}; // id fighter -> frames.json
const fighters = { A: { id: 'mrnc', pose: 'idle', t: 0 }, B: { id: 'jaka', pose: 'idle', t: 0 } };

// ---------------------------------------------------------------- skala 1080x1920 -> layar
function fit() {
  const s = Math.min(innerWidth / 1080, innerHeight / 1920);
  $('#root').style.transform = `scale(${s}) translate(-50%, -50%)`;
}
addEventListener('resize', fit);
fit();

// ---------------------------------------------------------------- suara
const sfx = {};
let lastHitSfx = 0;
function play(name, vol = 0.5) {
  if (name.startsWith('punch') || name === 'kick') {
    if (performance.now() - lastHitSfx < 150) return;
    lastHitSfx = performance.now();
  }
  const a = (sfx[name] ||= new Audio(`sfx/${name}.ogg`)).cloneNode();
  a.volume = vol;
  a.play().catch(() => {});
}

// ---------------------------------------------------------------- fighter
async function loadFrames(id) {
  if (!frames[id]) frames[id] = await fetch(`fighters/${id}/frames.json`).then((r) => r.json()).catch(() => ({}));
  return frames[id];
}
for (const p of ['idle', 'light', 'heavy', 'kick', 'hit', 'down', 'win', 'block']) for (const id of FIGHTERS) new Image().src = `fighters/${id}/${p}.png`;

function drawFighter(team) {
  const f = fighters[team];
  const fr = frames[f.id]?.[f.pose] || { anchor: [110, 250], size: [220, 250] };
  const img = $(`#f${team} img`);
  const [ax, ay] = fr.anchor;
  const [w, h] = fr.size;
  img.src = `fighters/${f.id}/${f.pose}.png`;
  img.style.width = `${w * SCALE}px`;
  img.style.height = `${h * SCALE}px`;
  img.style.top = `${-ay * SCALE}px`;
  // tim B dicerminkan biar hadap kiri; titik kaki (anchor) tetap di tengah
  if (team === 'A') { img.style.left = `${-ax * SCALE}px`; img.style.transform = ''; }
  else { img.style.left = `${-(w - ax) * SCALE}px`; img.style.transform = 'scaleX(-1)'; }
  $(`#f${team}`).classList.toggle('bob', f.pose === 'idle');
}

function setPose(team, pose, ms = 0) {
  const f = fighters[team];
  f.pose = pose;
  f.t = ms ? performance.now() + ms : 0;
  drawFighter(team);
}

// ---------------------------------------------------------------- garis pembatas (saling tahan)
// posisi garis = tarik tambang (battle-core: front = selisih poin / koLead); tiap komen geser & posisinya bertahan.
// push() cuma getaran kecil biar kerasa "ditarik", lalu hilang.
let shown = 0.5;
let nudge = 0;
const frontX = () => 150 + shown * 780; // 0 -> x150 (B dorong sampai ujung), 1 -> x930
function push(team, amount) {
  if (battle.state().phase !== 'fight') return;
  nudge = Math.max(-0.25, Math.min(0.25, nudge + (team === 'A' ? amount : -amount)));
}
const restPose = () => (battle.state().phase === 'fight' ? 'block' : 'idle');
let lastFrame = performance.now();
function frame(t) {
  const dt = Math.min(0.1, (t - lastFrame) / 1000);
  lastFrame = t;
  nudge *= Math.exp(-dt * 2.2); // dorongan balik pelan-pelan, kayak ditahan lawan
  const target = Math.max(0, Math.min(1, battle.state().front + nudge));
  shown += (target - shown) * Math.min(1, dt * 9);
  const x = frontX();
  $('#wall').style.left = `${x}px`;
  $('#zoneA').style.width = `${x}px`;
  $('#fA').style.left = $('#tagA').style.left = `${x - 150}px`;
  $('#fB').style.left = $('#tagB').style.left = `${x + 150}px`;
  $('#glowA').style.left = `${x - 340}px`;
  $('#glowB').style.left = `${x + 40}px`;
  $('#tugA').style.width = `${shown * 100}%`;
  $('#tugMid').style.left = `${shown * 100}%`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function attack(team, kind) {
  if (battle.state().phase !== 'fight') return;
  const foe = team === 'A' ? 'B' : 'A';
  setPose(team, kind, 260);
  setPose(foe, 'hit', 260);
  const me = $(`#f${team}`);
  const them = $(`#f${foe}`);
  me.classList.add(`lunge${team}`);
  them.classList.remove(`shake${foe}`);
  void them.offsetWidth;
  them.classList.add(`shake${foe}`);
  setTimeout(() => me.classList.remove(`lunge${team}`), 160);
  spark(frontX() + (Math.random() * 40 - 20), 330 + Math.random() * 220);
  play(kind === 'light' ? 'punch_light' : kind === 'kick' ? 'kick' : 'punch_heavy', kind === 'light' ? 0.35 : 0.55);
}

function spark(x, y) {
  const el = document.createElement('div');
  el.className = 'spark';
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  $('#arena').appendChild(el);
  setTimeout(() => el.remove(), 320);
}

function pop(team, text) {
  const el = document.createElement('div');
  el.className = 'pop bc';
  el.textContent = text;
  el.style.left = `${frontX() + (team === 'A' ? -150 : 150) + (Math.random() * 120 - 60)}px`;
  el.style.top = `${200 + Math.random() * 80}px`;
  el.style.color = team === 'A' ? '#ffb3ab' : '#b3cdff';
  $('#arena').appendChild(el);
  setTimeout(() => el.remove(), 1000);
}

function shout(id, text) {
  const el = $(id);
  el.textContent = text;
  el.classList.remove('on');
  void el.offsetWidth;
  el.classList.add('on');
}

// ---------------------------------------------------------------- feed & papan
function feed(text, team) {
  const ul = $('#feed');
  const li = document.createElement('li');
  li.textContent = text;
  if (team) li.className = team;
  ul.prepend(li);
  [...ul.children].forEach((x, i) => x.classList.toggle('old', i >= 2));
  while (ul.children.length > 5) ul.lastChild.remove();
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const teamName = (t, s = battle.state()) => (t === 'A' ? s.matchup.a.name : s.matchup.b.name);
const giftLabel = (team) => Object.entries(cfg.giftTeam || { Rose: 'A', TikTok: 'B' }).filter(([, t]) => t === team).map(([g]) => g);
const GIFT_ICON = { rose: '🌹', tiktok: '🎵' };

function renderStatic() {
  const s = battle.state();
  const root = document.documentElement.style;
  root.setProperty('--a', s.matchup.a.color || '#DA291C');
  root.setProperty('--b', s.matchup.b.color || '#1E4FA8');
  $('#nameA').textContent = s.matchup.a.name;
  $('#nameB').textContent = s.matchup.b.name;
  $('#tagA').textContent = s.matchup.a.name;
  $('#tagB').textContent = s.matchup.b.name;
  $('#mvpA h3').textContent = `MVP ${s.matchup.a.name}`;
  $('#mvpB h3').textContent = `MVP ${s.matchup.b.name}`;
  $('#round').textContent = `Ronde ${s.round}`;
  const g = (t) => giftLabel(t).map((x) => `${GIFT_ICON[x.toLowerCase()] || '🎁'} ${esc(x)}`).join(' / ');
  $('#legend').innerHTML = `
    <div class="la">${g('A')} = ${esc(s.matchup.a.name)}</div>
    <div class="lb">${g('B')} = ${esc(s.matchup.b.name)}</div>
    <div class="full">Komen "${esc(s.matchup.a.name)}" / A atau "${esc(s.matchup.b.name)}" / B buat gabung · gift lain ikut timmu · tap layar = pukulan</div>`;
}

function renderLive() {
  const s = battle.state();
  $('#scoreA').textContent = s.wins.A;
  $('#scoreB').textContent = s.wins.B;
  const left = Math.max(0, Math.ceil((s.endsAt - clock()) / 1000));
  $('#timer').textContent = s.phase === 'fight' ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : s.phase === 'lobby' ? 'SIAP' : 'SELESAI';
  for (const t of ['A', 'B']) {
    const rows = s.mvp[t];
    $(`#mvp${t} ol`).innerHTML = rows.length
      ? rows.map((m, i) => `<li><span>${i + 1}. ${esc(m.name)}</span><i>${m.points}</i></li>`).join('')
      : '<li class="empty">Belum ada. Gas dukung!</li>';
  }
  const cover = $('#cover');
  if (s.phase === 'lobby') {
    cover.classList.add('on');
    cover.querySelector('.box').innerHTML = `
      <div class="kicker bc">Ronde ${s.round} · Pilih timmu!</div>
      <div class="vs bc"><span class="a">${esc(s.matchup.a.name)}</span><em>VS</em><span class="b">${esc(s.matchup.b.name)}</span></div>
      <div class="how">Komen <b>A</b> atau <b>B</b> sekarang!</div>
      <div class="count bc">${left}</div>`;
  } else if (s.phase === 'result') {
    cover.classList.add('on');
  } else cover.classList.remove('on');
}

function showResult(ev) {
  const s = battle.state();
  const win = ev.winner;
  const title = win === 'draw' ? 'SERI!' : `${esc(teamName(win, s))} MENANG!`;
  const mvp = win === 'draw' ? [...s.mvp.A, ...s.mvp.B].sort((x, y) => y.points - x.points)[0] : s.mvp[win][0];
  $('#cover').querySelector('.box').innerHTML = `
    <div class="kicker bc">${ev.ko ? 'K.O.!' : 'Waktu habis'}</div>
    <div class="vs bc"><span class="${win === 'B' ? 'b' : 'a'}">${title}</span></div>
    <div class="how">Total menang: ${esc(s.matchup.a.name)} ${s.wins.A} – ${s.wins.B} ${esc(s.matchup.b.name)}</div>
    ${mvp ? `<div class="mvpline">⭐ MVP: ${esc(mvp.name)} (${mvp.points} poin)</div>` : ''}
    <div class="mvpline">Ronde berikutnya sebentar lagi…</div>`;
}

// ---------------------------------------------------------------- pin foto gifter (bulatan di bawah, per tim)
// Tiap yang ngegift nempel sampai ronde selesai; urut dari gift terbesar, yang teratas dapat mahkota.
const PIN_MAX = 6;
let pins = new Map(); // uid -> { name, avatar, team, points, round }
const safeAvatar = (u) => (typeof u === 'string' && /^https:\/\/[^\s"'()<>\\]+$/.test(u) ? u : null);

function pinGifter(uid, name, avatar, team, pts, round) {
  const k = `${round}|${uid || name}`;
  const p = pins.get(k) || { name, avatar: null, team, points: 0, round, fresh: true };
  p.points += pts;
  p.team = team;
  p.avatar = safeAvatar(avatar) || p.avatar;
  p.bump = true;
  pins.set(k, p);
  renderPins();
}

function renderPins() {
  const round = battle.state().round;
  for (const team of ['A', 'B']) {
    const box = $(`#pins${team}`);
    const list = [...pins.values()].filter((p) => p.round === round && p.team === team).sort((x, y) => y.points - x.points);
    box.innerHTML = '';
    list.slice(0, PIN_MAX).forEach((p, i) => {
      const el = document.createElement('div');
      el.className = `pin${i === 0 ? ' top' : ''}${p.fresh ? ' fresh' : p.bump ? ' bump' : ''}`;
      if (p.avatar) el.style.backgroundImage = `url("${p.avatar}")`;
      else el.textContent = (p.name || '?').trim().charAt(0).toUpperCase();
      el.title = p.name;
      const label = document.createElement('span');
      label.textContent = p.name;
      el.appendChild(label);
      box.appendChild(el);
      p.fresh = false;
      p.bump = false;
    });
    if (list.length > PIN_MAX) {
      const more = document.createElement('div');
      more.className = 'pin more';
      more.textContent = `+${list.length - PIN_MAX}`;
      box.appendChild(more);
    }
  }
}

// ---------------------------------------------------------------- ronde
async function newFighters() {
  const pool = (cfg.fighters?.length ? cfg.fighters : FIGHTERS).slice();
  const a = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
  const b = pool.length ? pool[Math.floor(Math.random() * pool.length)] : a;
  const stages = cfg.stages?.length ? cfg.stages : STAGES;
  $('#stage').style.backgroundImage = `url(stages/${stages[Math.floor(Math.random() * stages.length)]}.jpg)`;
  await Promise.all([loadFrames(a), loadFrames(b)]);
  fighters.A.id = a;
  fighters.B.id = b;
  setPose('A', 'idle');
  setPose('B', 'idle');
}

// ---------------------------------------------------------------- komentator (suara dari server, teks di layar)
let sock = null;
const sayLine = (text, prio) => { if (sock?.readyState === 1) sock.send(JSON.stringify({ type: 'say', text, prio })); };
let com = createCommentator({}, { say: sayLine });
let captionTimer = 0;
function caption(text) {
  const el = $('#caption');
  el.textContent = `🎙️ ${text}`;
  el.classList.add('on');
  clearTimeout(captionTimer);
  captionTimer = setTimeout(() => el.classList.remove('on'), Math.min(9000, 1500 + text.length * 70));
}

function onPhase(ev) {
  com.phase(ev, battle.state());
  if (ev.phase === 'lobby') {
    joined = new Map();
    for (const [k, p] of pins) if (p.round < battle.state().round) pins.delete(k);
    renderPins();
    $('#feed').innerHTML = '';
    newFighters();
    renderStatic();
    play('round');
  } else if (ev.phase === 'fight') {
    setPose('A', 'block');
    setPose('B', 'block');
    shout('#bigTxt', 'FIGHT!');
    play('fight', 0.6);
  } else if (ev.phase === 'result') {
    if (ev.winner === 'draw') { setPose('A', 'block'); setPose('B', 'block'); }
    else { setPose(ev.winner, 'win'); setPose(ev.winner === 'A' ? 'B' : 'A', 'down'); }
    play(ev.ko ? 'ko' : 'win', 0.6);
    saveWins();
    if (ev.ko) shout('#bigTxt', 'K.O.!');
    showResult(ev);
  }
}

setInterval(() => {
  let ev;
  while ((ev = battle.tick())) onPhase(ev);
  com.tick(battle.state());
  const t = performance.now();
  for (const team of ['A', 'B']) if (fighters[team].t && t > fighters[team].t && battle.state().phase === 'fight') setPose(team, restPose());
  renderLive();
}, 200);

// ---------------------------------------------------------------- input penonton
function onChat({ uid, name, text }) {
  const r = battle.chat(uid, name, text);
  if (!r.team) return;
  if (joined.get(uid || name) !== r.team) {
    joined.set(uid || name, r.team);
    feed(`${name} gabung ${teamName(r.team)}!`, r.team);
  }
  if (r.points) { com.input(); attack(r.team, 'light'); push(r.team, 0.01); pop(r.team, `+${r.points}`); }
  renderLive();
}

function onLike({ uid, name, count }) {
  const r = battle.like(uid, name, count);
  if (r.points) { com.input(); attack(r.team, 'light'); push(r.team, 0.006); pop(r.team, `+${r.points}`); }
}

function onGift({ uid, name, avatar, gift, coins, count = 1 }) {
  const r = battle.gift(uid, name, gift, coins, count);
  const s = battle.state();
  // gift di luar fight dihitung ronde berikut: pin-nya juga ikut ronde itu (lobi = ronde ini, hasil = ronde depan)
  if (r.points || r.banked) com.gift({ name, gift, team: r.team, super: r.super }, s);
  if (r.points || r.banked) pinGifter(uid, name, avatar, r.team, r.points || r.banked, s.phase === 'result' ? s.round + 1 : s.round);
  if (r.banked) {
    feed(`${name} kirim ${gift}${count > 1 ? ` x${count}` : ''} → ${teamName(r.team, s)} +${r.banked} (masuk ronde berikut)`, r.team);
    play('punch_light', 0.3);
    return;
  }
  if (!r.points) return;
  attack(r.team, r.super ? 'heavy' : Math.random() < 0.5 ? 'kick' : 'heavy');
  push(r.team, 0.02);
  pop(r.team, `+${r.points}`);
  feed(`${name} kirim ${gift}${count > 1 ? ` x${count}` : ''} → ${teamName(r.team, s)} +${r.points}`, r.team);
  if (r.super) {
    $('#flash').classList.remove('on');
    void $('#flash').offsetWidth;
    $('#flash').classList.add('on');
    shout('#superTxt', `SUPER ${teamName(r.team, s)}!`);
    play('whoosh_heavy', 0.7);
  }
  renderLive();
}

function applyCfg(next) {
  const key = JSON.stringify(next || {});
  if (key === cfgKey) return;
  cfgKey = key;
  cfg = next || {};
  com = createCommentator(cfg.commentary || {}, { say: sayLine });
  battle = createBattle(cfg, { now: clock, wins: battle.allWins() });
  onPhase({ type: 'phase', phase: 'lobby' });
}

// ---------------------------------------------------------------- koneksi ke live-engine
function connect() {
  const ws = new WebSocket(`ws://${location.host}/ws?role=game`);
  sock = ws;
  ws.onmessage = (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.type === 'state') applyCfg(m.scenario?.scene?.battle);
    else if (m.type === 'speak' && m.phase === 'game') caption(m.text);
    else if (m.type === 'game') {
      if (m.kind === 'chat') onChat(m);
      else if (m.kind === 'like') onLike(m);
      else if (m.kind === 'gift') onGift(m);
      else if (m.kind === 'follow') feed(`➕ ${m.name} follow, makasih!`);
      else if (m.kind === 'share') feed(`📣 ${m.name} share live, makasih!`);
    }
  };
  ws.onclose = () => setTimeout(connect, 2000);
}

onPhase({ type: 'phase', phase: 'lobby' });
connect();

// tes lokal tanpa TikTok: __battle.chat('Budi', 'mu'), __battle.gift('Sari', 'Rose', 1, 5)
window.__battle = {
  chat: (name, text) => onChat({ uid: `t-${name}`, name, text }),
  like: (name, n) => onLike({ uid: `t-${name}`, name, count: n }),
  gift: (name, gift, coins, count = 1, avatar = null) => onGift({ uid: `t-${name}`, name, avatar, gift, coins, count }),
  skip: (sec) => { skew += sec * 1000; },
  resetWins: () => { localStorage.removeItem(WINS_KEY); battle = createBattle(cfg, { now: clock }); onPhase({ type: 'phase', phase: 'lobby' }); },
  get state() { return battle.state(); },
};
