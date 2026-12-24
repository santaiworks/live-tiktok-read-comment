// Otak battle tim (tanpa DOM, bisa dites di Node): fase ronde, poin, tim, KO, MVP.
// Angka & tim datang dari scenarios/battle.json -> scene.battle.

const DEFAULTS = {
  lobbySec: 15, roundSec: 90, resultSec: 10, koLead: 300, superCoins: 30,
  points: { comment: 1, commentGapSec: 3, likeEvery: 10, like: 1, giftMul: 5 },
  giftTeam: { Rose: 'A', TikTok: 'B' },
  matchups: [
    { a: { name: 'MU', color: '#DA291C', keys: ['a', 'mu'] }, b: { name: 'Arsenal', color: '#1E4FA8', keys: ['b', 'arsenal'] } },
  ],
};

const words = (text) => String(text || '').toLowerCase().normalize('NFKC').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

export function createBattle(cfgIn = {}, { now = () => Date.now(), rand = Math.random, wins: savedWins = {} } = {}) {
  const cfg = { ...DEFAULTS, ...cfgIn, points: { ...DEFAULTS.points, ...(cfgIn.points || {}) } };
  if (!Array.isArray(cfg.matchups) || !cfg.matchups.length) cfg.matchups = DEFAULTS.matchups;
  const giftTeam = new Map(Object.entries(cfg.giftTeam || {}).map(([k, v]) => [k.toLowerCase(), v]));

  let round = 0;
  let phase = 'lobby';
  let endsAt = 0;
  let score, picks, lastComment, likeAcc, contrib;
  const pending = [];
  const bank = [];
  // jumlah menang per nama tim, cuma nambah waktu tim menang ronde (seri nggak nambah)
  const wins = Object.assign(Object.create(null), savedWins); // gift yang masuk di luar fase fight: dihitung begitu fight berikutnya mulai

  function startLobby() {
    round += 1;
    phase = 'lobby';
    endsAt = now() + cfg.lobbySec * 1000;
    score = { A: 0, B: 0 };
    picks = new Map();
    lastComment = new Map();
    likeAcc = new Map();
    contrib = new Map(); // `${team}|${uid}` -> { name, points }
  }
  startLobby();

  const matchup = () => cfg.matchups[(round - 1) % cfg.matchups.length];
  const losing = () => (score.A === score.B ? (rand() < 0.5 ? 'A' : 'B') : score.A < score.B ? 'A' : 'B');
  const keyOf = (uid, name) => String(uid || name || '?');

  function teamFromText(text) {
    const m = matchup();
    const list = words(text);
    if (/^\s*!/.test(String(text || ''))) list.shift(); // "!tim a" -> "a"
    const w = new Set(list);
    // kunci 1 huruf ("a", "b", "1") cuma sah kalau komennya cuma itu ("b aja" bukan pilih tim);
    // kunci 2 huruf ("mu") cuma sah di kata pertama ("semangat mu" bukan pilih tim)
    const hit = (k) => {
      k = String(k).toLowerCase();
      if (k.length === 1) return list.length === 1 && list[0] === k;
      if (k.length === 2) return list[0] === k;
      return w.has(k);
    };
    const hitA = (m.a.keys || []).some(hit);
    const hitB = (m.b.keys || []).some(hit);
    return hitA === hitB ? null : hitA ? 'A' : 'B';
  }

  function finish(winner, ko) {
    if (winner === 'A' || winner === 'B') {
      const n = winner === 'A' ? matchup().a.name : matchup().b.name;
      wins[n] = (wins[n] || 0) + 1;
    }
    phase = 'result';
    endsAt = now() + cfg.resultSec * 1000;
    return { type: 'phase', phase, winner, ko };
  }

  function add(team, uid, name, pts) {
    if (phase !== 'fight' || pts <= 0) return 0;
    score[team] += pts;
    const k = `${team}|${keyOf(uid, name)}`;
    const c = contrib.get(k) || { name: name || 'Seseorang', points: 0 };
    c.points += pts;
    c.name = name || c.name;
    contrib.set(k, c);
    if (Math.abs(score.A - score.B) >= cfg.koLead) pending.push(finish(score.A > score.B ? 'A' : 'B', true));
    return pts;
  }

  return {
    chat(uid, name, text) {
      const k = keyOf(uid, name);
      const team = teamFromText(text);
      if (!team) return { team: null, points: 0 };
      picks.set(k, team);
      if (phase !== 'fight') return { team, points: 0 };
      const t = now();
      if (t - (lastComment.get(k) ?? -Infinity) < cfg.points.commentGapSec * 1000) return { team, points: 0 };
      lastComment.set(k, t);
      return { team, points: add(team, uid, name, cfg.points.comment) };
    },
    like(uid, name, count) {
      const k = keyOf(uid, name);
      const team = picks.get(k) || losing();
      if (phase !== 'fight') return { team, points: 0 };
      const acc = (likeAcc.get(k) || 0) + Math.max(0, Number(count) || 0);
      const steps = Math.floor(acc / cfg.points.likeEvery);
      likeAcc.set(k, acc - steps * cfg.points.likeEvery);
      return { team, points: add(team, uid, name, steps * cfg.points.like) };
    },
    gift(uid, name, gift, coins, count = 1) {
      const k = keyOf(uid, name);
      const c = Math.max(1, Number(coins) || 1);
      const team = giftTeam.get(String(gift || '').toLowerCase()) || picks.get(k) || losing();
      let pts = c * Math.max(1, Number(count) || 1) * cfg.points.giftMul;
      if (cfg.points.giftCap > 0) pts = Math.min(pts, cfg.points.giftCap); // satu gift nggak bisa KO sendirian
      if (phase !== 'fight') {
        bank.push({ team, uid, name, pts });
        return { team, points: 0, super: c >= cfg.superCoins, banked: pts };
      }
      return { team, points: add(team, uid, name, pts), super: c >= cfg.superCoins };
    },
    tick() {
      if (pending.length) return pending.shift();
      if (now() < endsAt) return null;
      if (phase === 'lobby') {
        phase = 'fight';
        endsAt = now() + cfg.roundSec * 1000;
        for (const g of bank.splice(0)) add(g.team, g.uid, g.name, g.pts);
        return { type: 'phase', phase };
      }
      if (phase === 'fight') return finish(score.A === score.B ? 'draw' : score.A > score.B ? 'A' : 'B', false);
      startLobby();
      return { type: 'phase', phase };
    },
    allWins() { return { ...wins }; },
    state() {
      const m = matchup();
      const top = (team) => [...contrib.entries()]
        .filter(([k]) => k.startsWith(`${team}|`))
        .map(([, v]) => ({ name: v.name, points: v.points }))
        .sort((x, y) => y.points - x.points)
        .slice(0, 3);
      return {
        phase, endsAt, round,
        matchup: { a: { name: m.a.name, color: m.a.color }, b: { name: m.b.name, color: m.b.color } },
        score: { ...score },
        wins: { A: wins[m.a.name] || 0, B: wins[m.b.name] || 0 },
        // posisi garis pembatas: 0.5 = tengah, 1 = A dorong sampai ujung (KO), 0 = B
        front: Math.min(1, Math.max(0, 0.5 + ((score.A - score.B) / cfg.koLead) * 0.5)),
        mvp: { A: top('A'), B: top('B') },
      };
    },
  };
}
