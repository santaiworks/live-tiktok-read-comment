// Komentator battle: mutusin KAPAN ngomong & kalimat APA. Suaranya dibikin server (TTS NPC skenario).
// Kalimat bisa diganti di scenarios/battle.json -> scene.battle.commentary (on: false = komentator diam).
// Isian: {a} {b} nama tim, {round}, {name} {gift} {team} (gift), {leader} {trailer}, {winner} {mvp}.

export const DEFAULT_LINES = {
  lobby: ['Ronde {round}! {a} lawan {b}! Komen A atau B, pilih jagoanmu!', 'Siap-siap! {a} kontra {b}! Ketik nama tim kesayanganmu sekarang!'],
  fight: ['Fight! Dorong terus!', 'Mulai! Tahan garisnya, jangan kasih kendor!'],
  superGift: ['Gila! {name} kirim {gift}, {team} ngamuk!', 'Wih wih wih! {gift} dari {name}! {team} dorong habis-habisan!'],
  gift: ['Makasih {name}! {team} maju!', '{name} nyumbang tenaga buat {team}!', 'Mantap {name}, {team} makin kuat!'],
  edge: ['{trailer} udah mepet ujung! Tahan, tahan!', 'Bahaya! {trailer} hampir K.O.! Pendukung {trailer} mana suaranya?'],
  lead: ['Wah! {leader} balik unggul!', 'Berbalik! Sekarang {leader} yang dorong!'],
  time30: ['Tiga puluh detik lagi! Gas terus!'],
  time10: ['Sepuluh detik terakhir!'],
  quiet: ['Ayo komen {a} atau {b}! Garisnya nganggur nih!', 'Sepi amat, pendukung {a} sama {b} pada tidur ya?'],
  ko: ['K.O.! {winner} menang telak! MVP-nya {mvp}, mantap!'],
  win: ['Waktu habis! {winner} menang! Terima kasih {mvp}!'],
  draw: ['Waktu habis, seri! Nggak ada yang mau ngalah!'],
};

const GAP = 5000; // jarak minimal antar kalimat biasa
const GIFT_GAP = 6000; // jarak minimal antar ucapan makasih gift kecil
const QUIET = 15000; // fight tanpa input selama ini -> komentator manas-manasin

export function createCommentator(cfg = {}, { say, now = () => Date.now(), rand = Math.random } = {}) {
  const on = cfg.on !== false;
  const lines = (k) => (Array.isArray(cfg[k]) && cfg[k].length ? cfg[k] : DEFAULT_LINES[k]);
  let lastSaid = -Infinity;
  let lastGift = -Infinity;
  let lastInput = null; // null = belum fight, jadi belum ada "sepi"
  let lastQuiet = -Infinity;
  let leader = null;
  let edgeCalled = { A: false, B: false };
  let warned = { 30: false, 10: false };

  const vars = (s, extra = {}) => ({ a: s.matchup.a.name, b: s.matchup.b.name, round: s.round, ...extra });
  const fill = (tpl, v) => tpl.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? '').toString());
  function speak(kind, s, extra, { prio = false, force = false } = {}) {
    if (!on) return false;
    if (!prio && !force && now() - lastSaid < GAP) return false;
    const list = lines(kind);
    const text = fill(list[Math.floor(rand() * list.length)], vars(s, extra)).trim();
    if (!text) return false;
    lastSaid = now();
    say(text, prio);
    return true;
  }
  const nameOf = (s, t) => (t === 'A' ? s.matchup.a.name : s.matchup.b.name);

  return {
    phase(ev, s) {
      if (ev.phase === 'lobby') {
        leader = null;
        edgeCalled = { A: false, B: false };
        warned = { 30: false, 10: false };
        lastInput = null;
        speak('lobby', s, {}, { prio: true });
      } else if (ev.phase === 'fight') {
        lastInput = now();
        speak('fight', s, {}, { prio: true });
      } else if (ev.phase === 'result') {
        lastInput = null;
        const w = ev.winner;
        const top = w === 'draw' ? [...s.mvp.A, ...s.mvp.B].sort((x, y) => y.points - x.points)[0] : s.mvp[w]?.[0];
        const extra = { winner: w === 'draw' ? '' : nameOf(s, w), mvp: top?.name || 'semua pendukung' };
        speak(w === 'draw' ? 'draw' : ev.ko ? 'ko' : 'win', s, extra, { prio: true });
      }
    },
    input() {
      if (lastInput !== null) lastInput = now();
    },
    gift({ name, gift, team, super: big }, s) {
      this.input();
      const extra = { name, gift, team: nameOf(s, team) };
      if (big) return speak('superGift', s, extra, { force: true });
      if (now() - lastGift < GIFT_GAP) return false;
      if (speak('gift', s, extra)) lastGift = now();
      return true;
    },
    tick(s) {
      if (!on || s.phase !== 'fight') return;
      // garis hampir mentok: sekali per sisi, boleh lagi kalau sempat balik ke tengah
      if (s.front > 0.3 && s.front < 0.7) edgeCalled = { A: false, B: false };
      const pushed = s.front >= 0.85 ? 'B' : s.front <= 0.15 ? 'A' : null; // tim yang kepepet
      if (pushed && !edgeCalled[pushed]) {
        edgeCalled[pushed] = true;
        const lead = pushed === 'A' ? 'B' : 'A';
        return void speak('edge', s, { trailer: nameOf(s, pushed), leader: nameOf(s, lead) }, { force: true });
      }
      const left = (s.endsAt - now()) / 1000;
      for (const sec of [10, 30]) {
        if (!warned[sec] && left <= sec && left > sec - 5) {
          warned[sec] = true;
          return void speak(`time${sec}`, s, {}, { force: true });
        }
      }
      const diff = s.score.A - s.score.B;
      if (diff) {
        const ahead = diff > 0 ? 'A' : 'B';
        if (!leader) leader = ahead;
        else if (ahead !== leader && speak('lead', s, { leader: nameOf(s, ahead) })) leader = ahead;
      }
      if (lastInput !== null && now() - lastInput >= QUIET && now() - lastQuiet >= QUIET) {
        if (speak('quiet', s)) lastQuiet = now();
      }
    },
  };
}
