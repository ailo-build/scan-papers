// The papers as a list. Every change gives a new list and leaves the old one as it was, so undoing is going back to it.
export const at = (list, id) => list.findIndex((p) => p.id === id);
export function moved(list, id, to) {
  const from = at(list, id), next = [...list];
  if (from < 0) return list;
  const [p] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(next.length, to)), 0, p);
  return next.every((x, i) => x === list[i]) ? list : next;
}
export const without = (list, ids) => list.filter((p) => !ids.includes(p.id));
export const changed = (list, ids, how) => list.map((p) => (ids.includes(p.id) ? { ...p, ...how(p) } : p));
export const turned = (list, ids) => changed(list, ids, (p) => ({ turn: (p.turn + 1) % 4 }));
export const isPhoto = (p) => p.kind === 'photo';
/** The look they all share, or '' when they differ or none is a photo. */
export const lookOf = (list) => { const l = new Set(list.filter(isPhoto).map((p) => p.look)); return l.size === 1 ? [...l][0] : ''; };

export class Past {
  constructor() { this.back = []; this.ahead = []; }
  note(list) { this.back.push(list); if (this.back.length > 60) this.back.shift(); this.ahead = []; }
  undo(now) { if (!this.back.length) return now; this.ahead.push(now); return this.back.pop(); }
  redo(now) { if (!this.ahead.length) return now; this.back.push(now); return this.ahead.pop(); }
}

/** How the photos go in the PDF: dots on the long side and JPG quality. The first is the usual one; the rest, to weigh less. */
export const STEPS = [{ most: 2200, quality: 0.74 }, { most: 1900, quality: 0.62 }, { most: 1600, quality: 0.55 }, { most: 1350, quality: 0.48 }, { most: 1100, quality: 0.42 }, { most: 900, quality: 0.36 }];
/** The first step whose file fits. weigh(step) gives the file. { bytes, step, fits } */
export async function lightest(limit, make) {
  let got;
  for (let step = 0; step < STEPS.length; step++) {
    got = { bytes: await make(step), step };
    if (!limit || got.bytes.length <= limit) return { ...got, fits: true };
    // Far from it: the steps in between wouldn't do either.
    while (step < STEPS.length - 2 && got.bytes.length * (STEPS[step + 1].most / STEPS[got.step].most) ** 2 * (STEPS[step + 1].quality / STEPS[got.step].quality) > limit * 1.35) step++;
  }
  return { ...got, fits: false };
}

/** What comes back from the browser's drawer is checked piece by piece. */
export function readWork(raw) {
  if (!raw || typeof raw.id !== 'string' || !Array.isArray(raw.pages)) return null;
  const num = (n) => Number.isFinite(n), quad = (q) => (Array.isArray(q) && q.length === 4 && q.every((p) => num(p?.x) && num(p?.y)) ? q.map(({ x, y }) => ({ x, y })) : null);
  const pages = raw.pages.filter((p) => p && typeof p.id === 'string' && typeof p.src === 'string' && ['photo', 'pdf'].includes(p.kind))
    .map((p) => ({ id: p.id, src: p.src, kind: p.kind, n: num(p.n) ? p.n : 0, turn: [0, 1, 2, 3].includes(p.turn) ? p.turn : 0, look: ['color', 'gray', 'bw', 'photo'].includes(p.look) ? p.look : 'color', quad: quad(p.quad), guess: quad(p.guess), ask: !!p.ask }));
  return pages.length ? { id: raw.id, name: String(raw.name || '').slice(0, 140), updatedAt: raw.updatedAt || 0, saved: !!raw.saved, pages } : null;
}
