// Antrian prioritas: VIP > priority tinggi (gift) > yang lebih jarang dijawab > nomor antrian lebih kecil.
export class PriorityQueue {
  constructor() {
    this.reset();
  }

  reset() {
    this.entries = new Map(); // userId -> entry
    this.bank = new Map(); // userId -> boost yang dikumpulkan sebelum ikut antri
    this.counter = 0;
  }

  get size() {
    return this.entries.size;
  }

  has(userId) {
    return this.entries.has(userId);
  }

  get(userId) {
    return this.entries.get(userId);
  }

  add(user, reason, prefix) {
    const no = ++this.counter;
    const saved = this.bank.get(user.id) || emptyBoost();
    this.bank.delete(user.id);
    const entry = {
      userId: user.id,
      name: user.name,
      avatar: user.avatar || null,
      reason,
      ticketNo: no,
      ticket: `${prefix}-${String(no).padStart(3, '0')}`,
      joinedAt: Date.now(),
      ...saved,
    };
    this.entries.set(user.id, entry);
    return entry;
  }

  // Tambah prioritas. Kalau user belum antri, disimpan dulu di bank.
  boost(userId, { priority = 0, approvalBonus = 0, vip = false, gifted = false }) {
    const target = this.entries.get(userId) || this.bank.get(userId) || emptyBoost();
    target.priority += priority;
    target.approvalBonus += approvalBonus;
    target.vip = target.vip || vip;
    target.gifted = target.gifted || gifted;
    if (this.entries.has(userId)) return target;
    this.bank.set(userId, target);
    return null;
  }

  list() {
    return [...this.entries.values()].sort(compare);
  }

  position(userId) {
    return this.list().findIndex((e) => e.userId === userId) + 1;
  }

  // Keluarkan dari antrian (mis. komennya ternyata melanggar). Boost-nya hangus.
  remove(userId) {
    return this.entries.delete(userId);
  }

  next() {
    const [top] = this.list();
    if (top) this.entries.delete(top.userId);
    return top || null;
  }
}

function emptyBoost() {
  return { priority: 0, approvalBonus: 0, vip: false, gifted: false };
}

function compare(a, b) {
  return (
    Number(b.vip) - Number(a.vip) ||
    b.priority - a.priority ||
    (a.servedBefore || 0) - (b.servedBefore || 0) ||
    a.ticketNo - b.ticketNo
  );
}
