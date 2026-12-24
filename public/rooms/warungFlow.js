/* Coordinates on the shop floor. The counter glass ends at z=.59.
   Customers enter from the right, then leave along the clear left aisle. */
export const counter = [0.34, 1.12];
export const line = [[1.28, 1.56], [2.2, 1.91], [3.12, 2.26], [4.04, 2.61]];
export const entrance = [5.55, 3.04];
export const shopShots = {
  hrd:  { p: [-0.8, 2.04, 4.18], t: [0, 1.51, -0.65] },
  duo:  { p: [-4.02, 2.55, 3.35], t: [0.12, 1.22, 0.28] },
  line: { p: [-3.68, 2.75, 5.15], t: [0.98, 1.23, 0.65] },
  room: { p: [-3.5, 3.05, 7.22], t: [1.64, 1.24, 0.97] },
};

export function faceNext(index) {
  const [x, z] = line[index];
  const [tx, tz] = index ? line[index - 1] : counter;
  return Math.atan2(tx - x, tz - z);
}

export function serveStanding(c, cashier, instant) {
  c.root.position.set(counter[0], 0, counter[1]);
  c.targetRot = Math.atan2(cashier.x - counter[0], cashier.z - counter[1]);
  if (instant) c.root.rotation.y = c.targetRot;
  c.path = [];
  c.onArrive = null;
  c.state = 'counter';
}

export function leaveShop(c) {
  const { x, z } = c.root.position;
  if (c.state === 'counter') return [[-1.45, 1.19], [-2.15, 2.9], [-5.6, 3.08]];
  // A withdrawn ticket leaves behind the queue without crossing the register.
  return [[x, Math.max(z, 3.18)], [6.8, 3.18]];
}

// Break at word boundaries when possible, never inside an emoji sequence.
const graphemes = new Intl.Segmenter('id', { granularity: 'grapheme' });
export function orderPages(text, fits) {
  const chars = Array.from(graphemes.segment(text.trim()), part => part.segment);
  const pages = [];
  while (chars.length) {
    let lo = 1, hi = chars.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (fits(chars.slice(0, mid).join(''))) lo = mid;
      else hi = mid - 1;
    }
    if (lo < chars.length && chars[lo] !== ' ') {
      const space = chars.lastIndexOf(' ', lo);
      if (space >= lo * .65) lo = space;
    }
    pages.push(chars.splice(0, lo).join('').trim());
    while (chars[0] === ' ') chars.shift();
  }
  return pages;
}
