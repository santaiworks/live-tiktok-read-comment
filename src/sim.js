// Generator event palsu buat ngetes tanpa live.
const NAMES = ['Budi', 'Siti', 'Andi', 'Rina', 'Joko', 'Mega', 'Dodi', 'Tari', 'Fajar', 'Nisa', 'Bayu', 'Lala'];
const REASONS = {
  galatama: ['gas', 'strike', 'ayo', '!kolam 2', '!kolam 3', '!kolam 4', '!kolam 5', '!kolam 6'],
  cuti: ['liburan ke Bali', 'nikahan sepupu', 'healing', 'nonton konser', 'anak sakit', 'mudik', 'pindahan kos', 'capek banget'],
  'it-support': ['laptop blue screen', 'wifi lemot', 'printer macet', 'lupa password', 'mouse gerak sendiri', 'excel crash'],
  ramalan: ['cek khodam aku dong mbah', 'jodoh aku kapan datang', 'aku cocok kerja apa', 'halo mbah', 'rezeki tahun ini gimana', 'gebetan aku suka nggak ya'],
  // battle tim: komen pilih/dukung tim (nama tim ronde pertama + A/B biar jalan di semua ronde)
  battle: ['a', 'b', 'A', 'B', 'mu', 'arsenal', 'MU juara!', 'arsenal gas', 'gas MU', 'b', 'aku dukung arsenal', 'mu mu mu'],
  detektif: ['halo kak', 'cek outfit aku dong', 'besok ngedate pakai apa ya', 'kondangan minggu depan', 'ke kampus enaknya pakai apa', 'lagi mager banget', 'hoodie hitam siang bolong', 'mau ke pantai', 'interview kerja besok'],
};
const GIFTS = [
  { name: 'Rose', diamonds: 1 },
  { name: 'TikTok', diamonds: 1 },
  { name: 'Finger Heart', diamonds: 5 },
  { name: 'Doughnut', diamonds: 30 },
  { name: 'Hat and Mustache', diamonds: 99 },
  { name: 'Corgi', diamonds: 299 },
];

const rand = (list) => list[Math.floor(Math.random() * list.length)];

export function fakeUser() {
  const name = rand(NAMES);
  return { id: `sim-${name.toLowerCase()}`, name, avatar: null };
}

export function fakeEvent(engine, kind) {
  const user = fakeUser();
  const scenario = engine.snapshot().scenario;
  switch (kind) {
    case 'chat':
      if (scenario.scene?.mode === 'game') return engine.onChat({ user, text: rand(REASONS[scenario.id] || ['hihu']) });
      return engine.onChat({ user, text: `${scenario.command} ${rand(REASONS[scenario.id] || REASONS.cuti)}` });
    case 'gift': {
      const g = Math.random() < 0.8 ? GIFTS[Math.floor(Math.random() * 3)] : rand(GIFTS);
      return engine.onGift({ user, ...g, count: Math.random() < 0.3 ? 3 : 1 });
    }
    case 'like':
      return engine.onLike({ user, count: 15 + Math.floor(Math.random() * 40) });
    case 'follow':
      return engine.onSocial('follow', { user });
    case 'join':
      return engine.onJoin({ user: { ...user, id: `${user.id}-${Date.now()}` } });
    default:
      return undefined;
  }
}

export function startSimulator(engine) {
  // SIM_QUIET=true: nggak ada penonton palsu otomatis (buat ngetes kondisi sepi)
  if (process.env.SIM_QUIET === 'true') return console.log('[sim] mode simulasi diam: event cuma dari tombol admin');
  console.log('[sim] mode simulasi aktif: event palsu tiap beberapa detik');
  const loop = () => {
    const r = Math.random();
    fakeEvent(engine, r < 0.4 ? 'chat' : r < 0.65 ? 'like' : r < 0.85 ? 'gift' : r < 0.93 ? 'join' : 'follow');
    setTimeout(loop, 1500 + Math.random() * 2500);
  };
  loop();
}
