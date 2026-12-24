import 'dotenv/config';
import { createLake } from './lake.js';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { ROOT, RULES_PATH, SCENARIO_DIR, listScenarios, validateRules } from './config.js';
import { createAI } from './ai.js';
import { createTTS } from './tts.js';
import { createEngine } from './engine.js';
import { connectTikTok } from './tiktok.js';
import { fakeEvent, startSimulator } from './sim.js';
import { parseMatchups, formatMatchups } from './matchups.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '127.0.0.1'; // cuma bisa diakses dari laptop sendiri
const SIM = process.argv.includes('--sim');
const PUBLIC = path.join(ROOT, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.mp3': 'audio/mpeg', '.png': 'image/png', '.svg': 'image/svg+xml' };

// SETTINGS_PATH bisa diarahkan ke file lain (dipakai tes, biar nggak nimpa pilihan skenario server live)
const SETTINGS_PATH = process.env.SETTINGS_PATH || path.join(ROOT, 'config', 'settings.json');

const clients = new Set(); // { ws, role }
let tiktokStatus = SIM ? 'mode simulasi' : 'belum terhubung';
let tiktok = null; // koneksi TikTok aktif (punya .stop())
let tiktokUsername = readSettings().tiktokUsername || cleanUsername(process.env.TIKTOK_USERNAME || '');

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
  } catch {
    return {};
  }
}

function saveSettings(patch) {
  fs.writeFileSync(SETTINGS_PATH, `${JSON.stringify({ ...readSettings(), ...patch }, null, 2)}\n`);
}

// Terima "santaiworks", "@santaiworks", atau link profil/live TikTok.
function cleanUsername(input) {
  const text = String(input).trim();
  const fromUrl = text.match(/tiktok\.com\/@([\w.]+)/i);
  const name = (fromUrl ? fromUrl[1] : text).replace(/^@/, '');
  return /^[\w.]{2,24}$/.test(name) ? name : '';
}

function setTiktokStatus(s) {
  tiktokStatus = s;
  console.log(`[tiktok] ${s}`);
  broadcast({ type: 'status-tiktok', tiktok: s, username: tiktokUsername });
}

// Kirim ke panel admin saja (overlay nggak perlu lihat).
function sendAdmins(msg) {
  const data = JSON.stringify(msg);
  for (const c of clients) if (c.role === 'admin' && c.ws.readyState === 1) c.ws.send(data);
}

// Semua event TikTok mentah dicatat dulu (terminal + admin), baru diteruskan ke engine.
// Jadi kelihatan bedanya "komen nggak masuk" vs "komen masuk tapi bukan !cuti".
function rawLog(text) {
  console.log(`[live] ${text}`);
  sendAdmins({ type: 'raw', text });
}
let likeTally = 0;
setInterval(() => {
  if (likeTally) rawLog(`❤ ${likeTally} like dalam 10 detik terakhir`);
  likeTally = 0;
}, 10_000);
const tappedEngine = {
  onChat: (e) => { rawLog(`💬 ${e.user.name}: ${e.text}`); engine.onChat(e); },
  onGift: (e) => { rawLog(`🎁 ${e.user.name} kirim ${e.name} x${e.count || 1} (${e.diamonds} diamond)`); engine.onGift(e); },
  onLike: (e) => { likeTally += e.count; engine.onLike(e); },
  onSocial: (kind, e) => { rawLog(`➕ ${e.user.name} ${kind}`); engine.onSocial(kind, e); },
  onJoin: (e) => { rawLog(`👋 ${e.user.name} masuk`); engine.onJoin(e); },
  onLiveRoom: (roomId) => engine.onLiveRoom(roomId),
};

function startTikTok(username) {
  stopTikTok();
  tiktokUsername = username;
  tiktok = connectTikTok({
    username, apiKey: process.env.EULER_API_KEY, engine: tappedEngine, onStatus: setTiktokStatus,
    onLive(connected) {
      engine.setLive(connected);
      sendAdmins(status());
    },
  });
}

function stopTikTok() {
  tiktok?.stop();
  tiktok = null;
}

let lake;
function broadcast(msg) {
  if (msg.type === 'game' && engine.scenarioId === 'galatama') {
    lake?.receive(msg);
    return;
  }
  const data = JSON.stringify(msg);
  for (const c of clients) if (c.ws.readyState === 1) c.ws.send(data);
}

const ai = createAI();
const tts = createTTS();
const engine = createEngine({
  ai,
  tts,
  broadcast,
  hasOverlay: () => [...clients].some((c) => c.role === 'overlay'),
  scenarioId: readSettings().scenario || process.env.SCENARIO || 'cuti', // pilihan terakhir di admin menang
});


function fishUpdate(msg) {
  const json = JSON.stringify(msg);
  for (const c of clients) if (c.role === 'game' && c.ws.readyState === 1 && c.ws.bufferedAmount < 65536) c.ws.send(json);
}
function lakeTick() {
  if (engine.scenarioId !== 'galatama') return;
  lake ??= createLake(path.join(ROOT,'data',SIM ? 'galatama-sim.sqlite' : 'galatama.sqlite'),fishUpdate,engine.gameSay);
  lake.tick();
}
lakeTick();
setInterval(lakeTick, 500);

function status() {
  return {
    type: 'status',
    tiktok: tiktokStatus,
    tiktokUsername,
    tiktokActive: Boolean(tiktok),
    ai: !ai.enabled() ? 'mati (template)' : engine.live ? `aktif (${ai.model})` : 'menunggu live TikTok',
    tts: tts.enabled ? tts.voice : 'mati',
    scenarios: listScenarios(),
    scenario: engine.scenarioId,
    rules: fs.readFileSync(RULES_PATH, 'utf8'),
  };
}

// ---------- HTTP: file statis + simpan rules ----------
const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === 'POST' && url.pathname === '/api/rules') {
    let body = '';
    req.on('data', (c) => {
      body += c;
      if (body.length > 100_000) req.destroy();
    });
    req.on('end', () => {
      try {
        const rules = validateRules(JSON.parse(body));
        fs.writeFileSync(RULES_PATH, `${JSON.stringify(rules, null, 2)}\n`);
        res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}');
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  const rel = url.pathname === '/' ? '/overlay.html' : decodeURIComponent(url.pathname);
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) return res.writeHead(403).end();
  fs.readFile(file, (err, data) => {
    if (err) return res.writeHead(404).end('not found');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(data);
  });
});

// ---------- WebSocket: overlay & admin ----------
const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('error', () => {}); // error port ditangani di server.on('error')
wss.on('connection', (ws, req) => {
  const wantRole = new URL(req.url, 'http://x').searchParams.get('role');
  const role = wantRole === 'admin' || wantRole === 'game' ? wantRole : 'overlay'; // game = halaman game (runner), bukan overlay NPC
  const client = { ws, role };
  clients.add(client);
  ws.send(JSON.stringify(engine.snapshot()));
  if (role === 'admin') ws.send(JSON.stringify(status()));

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.type === 'spoken') return engine.onSpoken(msg.id);
    if (msg.type === 'say' && role === 'game') return engine.gameSay(msg.text, msg.prio === true);
    if (role !== 'admin') return;
    try {
      switch (msg.type) {
        case 'sim':
          fakeEvent(engine, msg.kind);
          break;
        case 'chat':
          engine.onChat({ user: { id: `manual-${msg.name}`, name: msg.name, avatar: typeof msg.avatar === 'string' ? msg.avatar : null }, text: msg.text });
          break;
        case 'scenario':
          try {
            engine.setScenario(msg.id);
            saveSettings({ scenario: engine.scenarioId });
            lakeTick(); // diingat waktu npm start berikutnya
          } catch (err) {
            console.warn(`[engine] gagal ganti skenario: ${err.message}`);
          }
          broadcast(status());
          break;
        case 'skip':
          engine.skip();
          break;
        case 'clear':
          engine.clear();
          break;
        case 'pause':
          engine.setPaused(msg.value);
          break;
        case 'host':
          engine.setHostLive(msg.value);
          break;
        case 'npc':
          engine.setNpc(msg.value);
          try {
            // simpan juga ke rules.json supaya tetap mati/nyala setelah restart
            const rules = JSON.parse(fs.readFileSync(RULES_PATH, 'utf8'));
            rules.npc = { ...(rules.npc || {}), enabled: Boolean(msg.value) };
            fs.writeFileSync(RULES_PATH, `${JSON.stringify(validateRules(rules), null, 2)}\n`);
          } catch (err) {
            console.warn(`[engine] gagal simpan setelan NPC: ${err.message}`);
          }
          break;
        case 'event':
          engine.forceEvent();
          break;
        case 'gimmick':
          if (!engine.startGimmick(String(msg.kind))) console.warn('[engine] gimmick nggak bisa dimulai (skenario tanpa gimmick / ronde lain masih jalan)');
          break;
        case 'chat-mode': {
          const rules = JSON.parse(fs.readFileSync(RULES_PATH, 'utf8'));
          rules.chat = { ...(rules.chat || {}), mode: msg.mode === 'command' ? 'command' : 'any' };
          fs.writeFileSync(RULES_PATH, `${JSON.stringify(validateRules(rules), null, 2)}\n`);
          engine.setChatMode(rules.chat.mode);
          broadcast(status());
          break;
        }
        case 'board-reset':
          engine.resetBoard();
          break;
        case 'yap-topics': {
          // topik cerita AI saat sepi, disimpan ke skenario yang lagi aktif; engine reload lewat watcher
          const id = engine.scenarioId;
          if (!/^[\w-]+$/.test(id)) throw new Error('skenario aktif tidak valid');
          const topics = (Array.isArray(msg.topics) ? msg.topics : [])
            .map((t) => String(t).replace(/\s+/g, ' ').trim().slice(0, 200))
            .filter(Boolean)
            .slice(0, 50);
          const file = path.join(SCENARIO_DIR, `${id}.json`);
          const sc = JSON.parse(fs.readFileSync(file, 'utf8'));
          sc.scene = { ...(sc.scene || {}), yapTopics: topics };
          fs.writeFileSync(file, `${JSON.stringify(sc, null, 2)}\n`);
          ws.send(JSON.stringify({ type: 'toast', kind: 'info', text: `Topik cerita ${id} disimpan (${topics.length} topik)` }));
          break;
        }
        case 'battle-matchups': {
          // daftar pertandingan battle ("MU vs Arsenal" per baris), disimpan ke skenario aktif; ronde muter terus sesuai urutan
          const id = engine.scenarioId;
          if (!/^[\w-]+$/.test(id)) throw new Error('skenario aktif tidak valid');
          const file = path.join(SCENARIO_DIR, `${id}.json`);
          const sc = JSON.parse(fs.readFileSync(file, 'utf8'));
          if (!sc.scene?.battle) throw new Error('skenario aktif bukan battle');
          const list = parseMatchups(msg.text, sc.scene.battle.matchups);
          if (!list.length) {
            ws.send(JSON.stringify({ type: 'toast', kind: 'warn', text: 'Nggak ada pertandingan yang kebaca. Tulis per baris, contoh: MU vs Arsenal' }));
            break;
          }
          sc.scene.battle.matchups = list;
          fs.writeFileSync(file, `${JSON.stringify(sc, null, 2)}\n`);
          ws.send(JSON.stringify({ type: 'toast', kind: 'info', text: `Pertandingan disimpan (${list.length}): ${formatMatchups(list).replace(/\n/g, ', ')}. Ronde baru mulai.` }));
          break;
        }
        case 'board-config': {
          // simpan ke rules.json; engine otomatis reload lewat watcher
          const rules = JSON.parse(fs.readFileSync(RULES_PATH, 'utf8'));
          const num = (v, d, min, max) => Math.max(min, Math.min(max, Number.isFinite(Number(v)) ? Math.round(Number(v)) : d));
          rules.leaderboard = {
            _info: 'Papan Top Donatur & Top Penyemangat di overlay. Muncul kalau total >= minimal.',
            enabled: Boolean(msg.enabled),
            size: num(msg.size, 3, 1, 5),
            minDiamonds: num(msg.minDiamonds, 1, 0, 1_000_000),
            minLikes: num(msg.minLikes, 50, 0, 10_000_000),
          };
          fs.writeFileSync(RULES_PATH, `${JSON.stringify(validateRules(rules), null, 2)}\n`);
          broadcast(status());
          break;
        }
        case 'tiktok-connect': {
          const username = cleanUsername(msg.username);
          if (!username) throw new Error('Username TikTok tidak valid');
          saveSettings({ tiktokUsername: username });
          startTikTok(username);
          broadcast(status());
          break;
        }
        case 'tiktok-disconnect':
          stopTikTok();
          setTiktokStatus('diputus manual');
          broadcast(status());
          break;
        default:
      }
    } catch (err) {
      ws.send(JSON.stringify({ type: 'toast', kind: 'warn', text: err.message }));
    }
  });
  ws.on('close', () => clients.delete(client));
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n  Port ${PORT} sudah dipakai. Tutup engine lain yang masih jalan, atau ganti PORT di .env.\n`);
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  console.log(`\n  Overlay : http://localhost:${PORT}/overlay.html`);
  console.log(`  Admin   : http://localhost:${PORT}/admin.html\n`);
  console.log(`  AI      : ${status().ai}`);
  console.log(`  TTS     : ${status().tts}\n`);

  if (SIM) return startSimulator(engine);
  if (!tiktokUsername) {
    tiktokStatus = 'username belum diisi, isi di panel admin';
    return console.warn(`[tiktok] ${tiktokStatus}`);
  }
  startTikTok(tiktokUsername);
});
