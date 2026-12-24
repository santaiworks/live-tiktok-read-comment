// Biro jodoh dukun: penonton yang minta dijodohin dipasangkan dengan penonton lain yang juga minta.
// Gender TIDAK ditebak dari nama/foto: cuma dari omongan penonton sendiri ("aku cewek", atau jawab "cowok" pas ditanya).
// Yang nggak pernah minta jodoh nggak pernah disebut / dipilih.
const M = new Set(['cowok', 'cowo', 'cwo', 'cowk', 'laki', 'cowoq', 'pria', 'lanang', 'lakik']);
const F = new Set(['cewek', 'cewe', 'cwe', 'cewk', 'ceweq', 'perempuan', 'wanita', 'wedok', 'gadis']);
const SELF = new Set(['aku', 'aq', 'ak', 'gw', 'gue', 'gua', 'saya', 'sy', 'ane', 'aing']);
const SEEK = new Set(['cari', 'cariin', 'carikan', 'nyari', 'mau', 'pengen', 'pingin', 'pacar', 'jodoh', 'jodohin', 'jodohkan', 'butuh']);

const words = (t) => String(t || '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
const genderOf = (w) => (M.has(w) ? 'm' : F.has(w) ? 'f' : null);

export function wantsJodoh(t) {
  const msg = words(t).join(' ');
  if (/\b(jangan|ga|gak|nggak|enggak|tidak|gamau|gakmau|bukan)\b/.test(msg)) return false;
  return /\b(jodohin|jodohkan|dijodohin|dijodohkan|jodohku)\b/.test(msg)
    || /\b(cari|cariin|carikan|nyari|mau|pengen|pingin|butuh|dapet|dapat) (aku |saya )?(pacar|jodoh|pasangan|cowo[kq]?|cewe[kq]?)\b/.test(msg)
    || /\bjodoh (aku|saya|gue|gw)\b/.test(msg)
    || /^(mbah )?((aku|saya|gue|gw) )?((cowok|cewek) )?(jomblo|jomlo|jodoh)( nih| dong| mbah)*$/.test(msg);
}

export function detectSeek(t) {
  const w = words(t);
  for (let i = 0; i < w.length; i++) {
    if (!SEEK.has(w[i])) continue;
    for (const x of w.slice(i + 1, i + 3)) if (genderOf(x)) return genderOf(x);
  }
  return null;
}

export function detectGender(t) {
  const w = words(t);
  for (let i = 0; i < w.length; i++) {
    if (!SELF.has(w[i])) continue;
    for (const x of w.slice(i + 1, i + 4)) {
      if (SEEK.has(x)) break; // "aku cari cowok" = yang dicari, bukan dirinya
      if (genderOf(x)) return genderOf(x);
    }
  }
  // jawaban pendek: "cowok" / "cewek mbah" / "mbah cewek"
  const rest = w.filter((x) => x !== 'mbah' && x !== 'nih' && x !== 'dong' && x !== 'kok');
  if (rest.length === 1 && genderOf(rest[0])) return genderOf(rest[0]);
  return null;
}

const other = (g) => (g === 'm' ? 'f' : 'm');

export function createMatchmaker({ now = () => Date.now(), windowMin = 30 } = {}) {
  const people = new Map(); // userId -> { name, gender, seek, askedAt, partner, pairedAt }
  const win = () => (typeof windowMin === 'function' ? windowMin() : windowMin) || 30;
  const fresh = (t) => t != null && now() - t < win() * 60_000;
  const wants = (p) => p.seek || other(p.gender);
  const paired = (p) => p.partner && fresh(p.pairedAt);

  function note(user, text) {
    const id = String(user?.id ?? '');
    if (!id) return null;
    const p = people.get(id) || {};
    p.name = user.name || p.name;
    const hadGender = p.gender;
    const g = detectGender(text);
    if (g) p.gender = g;
    const s = detectSeek(text);
    if (s) p.seek = s;
    if (wantsJodoh(text)) p.askedAt = now();
    people.delete(id);
    people.set(id, p);
    if (people.size > 2000) people.delete(people.keys().next().value);

    // cuma komen yang memang soal jodoh (atau jawaban "cowok/cewek" setelah ditanya) yang diurus biro jodoh;
    // komen lain dari orang yang sama (resolusi, rezeki, khodam) dijawab biasa
    const relevant = wantsJodoh(text) || (g && !hadGender && p.genderAsked);
    if (!fresh(p.askedAt) || !relevant) return null;
    if (!p.gender) {
      if (p.genderAsked) return { status: 'unknown' }; // udah pernah ditanya: jangan nanya terus
      p.genderAsked = true;
      return { status: 'ask-gender' };
    }
    if (paired(p)) {
      const q = people.get(p.partner);
      if (q) return { status: 'match', again: true, partner: { name: q.name, gender: q.gender } };
    }
    let best = null;
    for (const [qid, q] of people) {
      if (qid === id || !q.gender || !fresh(q.askedAt) || paired(q)) continue;
      if (q.gender !== wants(p) || wants(q) !== p.gender) continue;
      if (!best || q.askedAt > best[1].askedAt) best = [qid, q];
    }
    if (!best) return { status: 'none', gender: p.gender };
    const [qid, q] = best;
    p.partner = qid;
    q.partner = id;
    p.pairedAt = q.pairedAt = now();
    return { status: 'match', again: false, partner: { name: q.name, gender: q.gender } };
  }

  return { note, size: () => people.size };
}
