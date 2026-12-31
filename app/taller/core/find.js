// Where the paper is in a photo, and how sure that is. Two ways of looking, light patches (page.js) and straight edges, each
// propose four corners; then every proposal answers the same questions: is there an edge all along each side, is the inside
// lighter than the outside, does the edge end at the corner. Who calls it asks the person when it isn't sure: a page is never cut on a guess.
import { findCorners, areaOf, whiteEdge } from './page.js';

const TURNS = 180;
/** From here on it goes straight in. Below, the person decides. */
export const SURE = 0.6;
/** Light with little color counts as paper. Two softenings: noise and wood grain go, the edge of a sheet stays. */
function lightOf(data, W, H) {
  const v = new Float32Array(W * H);
  for (let i = 0; i < v.length; i++) { const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]; v[i] = 0.3 * r + 0.59 * g + 0.11 * b - 0.5 * Math.max(0, Math.max(r, g, b) - Math.min(r, g, b) - 25); }
  return blur(blur(v, W, H), W, H);
}
function blur(v, W, H) {
  const t = new Float32Array(v.length), out = new Float32Array(v.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; t[i] = (v[x ? i - 1 : i] + 2 * v[i] + v[x < W - 1 ? i + 1 : i]) / 4; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; out[i] = (t[y ? i - W : i] + 2 * t[i] + t[y < H - 1 ? i + W : i]) / 4; }
  return out;
}
const cross = (a, b) => { const k = a.c * b.s - a.s * b.c; return Math.abs(k) < 1e-6 ? null : { x: (a.r * b.s - b.r * a.s) / k, y: (a.c * b.r - b.c * a.r) / k }; };

/** The strongest straight edges: { c, s, r } with x*c + y*s = r. */
function linesOf(gx, gy, W, H, floor) {
  const R = Math.ceil(Math.hypot(W, H)), acc = new Float32Array(TURNS * (2 * R + 1)), cos = [], sin = [];
  for (let k = 0; k < TURNS; k++) { cos.push(Math.cos((k * Math.PI) / TURNS)); sin.push(Math.sin((k * Math.PI) / TURNS)); }
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const i = y * W + x, m = Math.hypot(gx[i], gy[i]);
    if (m < floor) continue;
    const at = Math.round((Math.atan2(gy[i], gx[i]) / Math.PI) * TURNS), w = Math.min(1, m / (floor * 4)) + 0.3;
    for (let d = -4; d <= 4; d++) { const k = (at + d + 2 * TURNS) % TURNS; acc[k * (2 * R + 1) + Math.round(x * cos[k] + y * sin[k]) + R] += w; }
  }
  const out = [], n = 2 * R + 1, least = Math.min(W, H) * 0.1;
  for (let round = 0; round < 30; round++) {
    let best = least, bk = -1, br = 0;
    for (let k = 0; k < TURNS; k++) for (let r = 1; r < n - 1; r++) { const v = acc[k * n + r] + 0.5 * (acc[k * n + r - 1] + acc[k * n + r + 1]); if (v > best) { best = v; bk = k; br = r; } }
    if (bk < 0) break;
    out.push({ c: cos[bk], s: sin[bk], r: br - R, k: bk, v: best });
    for (let d = -5; d <= 5; d++) for (let e = -5; e <= 5; e++) { let k = bk + d, r = br + e; if (k < 0 || k >= TURNS) { k = (k + TURNS) % TURNS; r = n - 1 - r; } if (r >= 0 && r < n) acc[k * n + r] = 0; }
  }
  return out;
}

/** data: RGBA of a small picture, 300 to 400 dots a side. { quad, sure } or null; quad from the top left, clockwise. sure: 0 to 1. */
export function findPaper(data, W, H) {
  const v = lightOf(data, W, H), gx = new Float32Array(W * H), gy = new Float32Array(W * H), hx = new Float32Array(W * H), hy = new Float32Array(W * H), mags = [];
  // Next to the light, the color: the blue band of a card is as dark as the table and still ends at a straight line.
  const tint = [0, 2].map((n) => { const m = new Float32Array(W * H); for (let i = 0; i < m.length; i++) m[i] = (data[i * 4 + n] - data[i * 4 + 1]) / 2; return blur(blur(m, W, H), W, H); });
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    let a = (v[i + 1] - v[i - 1]) / 2, b = (v[i + W] - v[i - W]) / 2;
    gx[i] = a; gy[i] = b;
    if ((x + y) % 5 === 0) mags.push(Math.hypot(a, b));
    for (const m of tint) { const c = (m[i + 1] - m[i - 1]) / 2, d = (m[i + W] - m[i - W]) / 2; if (c * c + d * d > a * a + b * b) { a = c; b = d; } }
    hx[i] = a; hy[i] = b;
  }
  mags.sort((a, b) => a - b);
  const quiet = mags[Math.floor(mags.length * 0.5)] || 0, floor = Math.max(0.9, Math.min(6, quiet * 2.2));
  const lines = linesOf(hx, hy, W, H, floor);
  const clampIn = (p) => p.x > -W * 0.06 && p.x < W * 1.06 && p.y > -H * 0.06 && p.y < H * 1.06;
  const quads = [], blob = findCorners(data, W, H);
  if (blob) quads.push(blob);
  // The frame of the photo is a side too, when the sheet goes past it.
  const frame = [{ c: 1, s: 0, r: 0, k: 0 }, { c: 1, s: 0, r: W - 1, k: 0 }, { c: 0, s: 1, r: 0, k: 90 }, { c: 0, s: 1, r: H - 1, k: 90 }].map((l) => ({ ...l, frame: true }));
  const all = [...lines, ...frame], apart = (a, b) => { const d = Math.abs(a.k - b.k); return Math.min(d, TURNS - d); }, pairs = [];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j];
    if ((a.frame && b.frame) || apart(a, b) > 32) continue;
    const flip = a.c * b.c + a.s * b.s < 0 ? -1 : 1, mid = { x: W / 2, y: H / 2 }, gap = Math.abs((mid.x * a.c + mid.y * a.s - a.r) - flip * (mid.x * b.c + mid.y * b.s - b.r));
    if (gap > Math.min(W, H) * 0.2) pairs.push([a, b]);
  }
  for (let i = 0; i < pairs.length; i++) for (let j = i + 1; j < pairs.length; j++) {
    const [a, b] = pairs[i], [c, d] = pairs[j];
    if (apart(a, c) < 45 || apart(b, d) < 45 || [a, b, c, d].filter((l) => l.frame).length > 1) continue;
    const q = [cross(a, c), cross(a, d), cross(b, d), cross(b, c)];
    if (q.every((p) => p && clampIn(p))) quads.push(q);
  }
  const at = (x, y) => v[Math.min(H - 1, Math.max(0, Math.round(y))) * W + Math.min(W - 1, Math.max(0, Math.round(x)))];
  let best = null;
  // First a quick look at all of them, then a slow one at the best.
  const few = quads.map((q, i) => { const o = order(q); return o && { q: o, score: glance(o) + (i ? 0 : 0.05) }; }).filter((x) => x && x.score > 0).sort((a, b) => b.score - a.score).slice(0, 60);
  for (const { q } of few) { const got = judge(q); if (got && (!best || got.score > best.score)) best = got; }
  if (!best) return null;
  best = settle(best);
  return { quad: best.quad.map((p) => ({ x: Math.min(W - 1, Math.max(0, p.x)), y: Math.min(H - 1, Math.max(0, p.y)) })), sure: best.sure, gain: best.gain };

  /** Is there an edge along most of it? Only the dots right there, with their direction. */
  function glance(q) {
    let sum = 0, least = 1, n = 0;
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
      if (len < Math.min(W, H) * 0.13) return 0;
      const nx = -dy / len, ny = dx / len;
      if ((Math.min(a.x, b.x) < 2.5 && Math.abs(dx) < 2) || (Math.max(a.x, b.x) > W - 3.5 && Math.abs(dx) < 2) || (Math.min(a.y, b.y) < 2.5 && Math.abs(dy) < 2) || (Math.max(a.y, b.y) > H - 3.5 && Math.abs(dy) < 2)) continue;
      let hit = 0;
      for (let t = 0.04; t < 1; t += 0.0766) {
        for (let o = -1; o <= 1; o++) {
          const x = Math.round(a.x + dx * t + nx * o), y = Math.round(a.y + dy * t + ny * o);
          if (x < 1 || y < 1 || x > W - 2 || y > H - 2) continue;
          const j = y * W + x;
          if (gx[j] * nx + gy[j] * ny > floor || Math.abs(hx[j] * nx + hy[j] * ny) > floor * 3) { hit++; break; }
        }
      }
      hit /= 13; sum += hit; n++;
      if (hit < least) least = hit;
    }
    return n < 3 ? 0 : sum / n + 0.7 * least + 0.35 * Math.min(0.7, areaOf(q) / (W * H)) - (n < 4 ? 0.2 : 0);
  }
  /** Each side once more, as the line through its own edge, dot by dot. */
  function settle(was) {
    const { quad } = was, c = { x: quad.reduce((n, p) => n + p.x, 0) / 4, y: quad.reduce((n, p) => n + p.y, 0) / 4 };
    const sides = quad.map((a, i) => {
      const b = quad[(i + 1) % 4], len = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
      let nx = -uy, ny = ux;
      if ((c.x - a.x) * nx + (c.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
      const pts = [];
      for (let t = 0.05; t <= 0.95; t += 0.015) {
        const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
        let top = floor * 0.8, off = null;
        for (let o = -4; o <= 4; o += 0.5) { const px = x + nx * o, py = y + ny * o; if (px < 1 || py < 1 || px > W - 2 || py > H - 2) continue; const g = at(px + nx, py + ny) - at(px - nx, py - ny); if (g / 2 > top) { top = g / 2; off = o; } }
        if (off != null) pts.push([t * len, off]);
      }
      if (pts.length < 14) return { c: ny, s: -nx, a, b, nx, ny, o0: 0, k: 0, len };
      let use = pts, k = 0, o0 = 0;
      for (let turn = 0; turn < 3; turn++) { const n = use.length, mt = use.reduce((s, p) => s + p[0], 0) / n, mo = use.reduce((s, p) => s + p[1], 0) / n; let tt = 0, to = 0; for (const p of use) { tt += (p[0] - mt) ** 2; to += (p[0] - mt) * (p[1] - mo); } k = tt ? to / tt : 0; o0 = mo - k * mt; const near = pts.filter((p) => Math.abs(p[1] - o0 - k * p[0]) < 1.2); if (near.length < 10) break; use = near; }
      return { a, nx, ny, o0, k, len, ux, uy };
    });
    const line = (s, i) => { const a = quad[i], b = quad[(i + 1) % 4], p = { x: a.x + s.nx * s.o0, y: a.y + s.ny * s.o0 }, r = { x: b.x + s.nx * (s.o0 + s.k * s.len), y: b.y + s.ny * (s.o0 + s.k * s.len) }, dx = r.x - p.x, dy = r.y - p.y, l = Math.hypot(dx, dy); return { c: -dy / l, s: dx / l, r: (-dy * p.x + dx * p.y) / l }; };
    const ls = sides.map(line), q = quad.map((p, i) => { const x = cross(ls[(i + 3) % 4], ls[i]); return x && Math.hypot(x.x - p.x, x.y - p.y) < 9 ? x : p; }), again = judge(q);
    return again && again.score >= was.score - 0.02 ? { ...again, sure: Math.max(again.sure, was.sure) } : was;
  }
  function judge(quad) {
    const area = areaOf(quad) / (W * H);
    if (area < 0.07 || area > 0.985) return null;
    const c = { x: quad.reduce((n, p) => n + p.x, 0) / 4, y: quad.reduce((n, p) => n + p.y, 0) / 4 }, seen = [];
    const goes = [[], [], [], []]; // at each corner, which of its two sides goes on
    let runs = 0, ends = 0, open = 0;
    for (let i = 0; i < 4; i++) {
      const a = quad[i], b = quad[(i + 1) % 4], z = quad[(i + 3) % 4], len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < Math.min(W, H) * 0.13) return null;
      const bend = Math.abs((a.x - z.x) * (b.y - a.y) - (a.y - z.y) * (b.x - a.x)) / (len * Math.hypot(a.x - z.x, a.y - z.y));
      if (bend < 0.78) return null; // sharper than 51 degrees: no sheet looks like that
      const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
      let nx = -uy, ny = ux;
      if ((c.x - a.x) * nx + (c.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
      const atEdge = (p) => p.x < 2.5 || p.x > W - 3.5 || p.y < 2.5 || p.y > H - 3.5;
      const step = (x, y, far = 2) => { // how much lighter it gets going in, at the best of a few places across the edge
        let top = 0;
        for (let o = -far; o <= far; o++) { const px = x + nx * o, py = y + ny * o; if (px < 1 || py < 1 || px > W - 2 || py > H - 2) continue; const j = Math.round(py) * W + Math.round(px), g = gx[j] * nx + gy[j] * ny, m = Math.hypot(gx[j], gy[j]); if (g > top && g > m * 0.8) top = g; const t = Math.abs(hx[j] * nx + hy[j] * ny); if (t * 0.7 > top && t > floor * 2.5 && t > Math.hypot(hx[j], hy[j]) * 0.9) top = t * 0.7; }
        return top;
      };
      if (atEdge(a) && atEdge(b) && (Math.abs(ux) > 0.995 || Math.abs(uy) > 0.995)) { open++; seen.push(null); continue; }
      let hit = 0, all = 0, lighter = 0, gain = 0;
      for (let t = 0.03; t <= 0.97; t += 0.94 / 40) {
        const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, g = step(x, y);
        all++;
        if (g > floor) hit++;
        const more = at(x + nx * 5, y + ny * 5) - at(x - nx * 5, y - ny * 5);
        gain += more;
        if (more > -1) lighter++;
      }
      // A plank or a tile goes on past the corner; the edge of a sheet ends there.
      for (const [p, sgn] of [[a, -1], [b, 1]]) { let on = 0, n = 0; for (let e = 4; e <= 14; e += 1.5) { const x = p.x + ux * sgn * e, y = p.y + uy * sgn * e; if (x < 2 || y < 2 || x > W - 3 || y > H - 3) continue; n++; if (step(x, y, 4) > floor) on++; } if (n > 3) { ends++; if (on / n >= 0.6) { runs++; goes[sgn < 0 ? i : (i + 1) % 4].push(i); } } }
      seen.push({ hit: hit / all, light: lighter / all, gain: gain / all });
    }
    const real = seen.filter(Boolean), least = Math.min(...real.map((s) => s.hit)), mean = real.reduce((n, s) => n + s.hit, 0) / real.length, lights = real.map((s) => s.light).sort((a, b) => a - b), light = lights[least > 0.9 ? 1 : 0], bright = lights.reduce((n, x) => n + x, 0) / lights.length, on = goes.filter((g) => g.length).length;
    if (open > 1 || mean < 0.35) return null;
    const past = ends ? runs / ends : 0;
    // Both sides that meet this one go on past it: this one is a line printed on the sheet, not its end.
    const short = [0, 1, 2, 3].filter((i) => goes[i].includes((i + 3) % 4) && goes[(i + 1) % 4].includes((i + 1) % 4)).length;
    const score = 0.9 * mean + 0.7 * least + 0.35 * bright + 0.35 * Math.min(0.7, area) - 0.6 * past - 0.25 * open - 0.7 * short - 0.12 * on;
    // A corner out of the photo, or one side twice as long as the one across from it: possible, and worth a question.
    const outside = quad.some((p) => p.x < -2 || p.y < -2 || p.x > W + 1 || p.y > H + 1), long = quad.map((a, i) => Math.hypot(a.x - quad[(i + 1) % 4].x, a.y - quad[(i + 1) % 4].y)), uneven = [0, 1].some((i) => Math.max(long[i], long[i + 2]) > 1.7 * Math.min(long[i], long[i + 2]));
    // The same as «short», with one of the two ends too close to the rim of the photo to tell.
    const rim = quad.map((p) => p.x < 12 || p.y < 12 || p.x > W - 13 || p.y > H - 13), hidden = [0, 1, 2, 3].some((i) => (goes[i].includes((i + 3) % 4) && rim[(i + 1) % 4]) || (goes[(i + 1) % 4].includes((i + 1) % 4) && rim[i]));
    const sure = Math.max(0, Math.min(1, (least - 0.45) / 0.35)) * Math.max(0, Math.min(1, (light - 0.5) / 0.3)) * (past > 0.4 ? 0.5 : 1) * (short ? 0.3 : on > 1 ? 0.55 : 1) * (open ? 0.55 : 1) * (area < 0.12 ? 0.6 : 1) * (outside || uneven || hidden ? 0.55 : 1);
    return { quad, score, sure, gain: real.reduce((n, x) => n + x.gain, 0) / real.length };
  }
}
/** From the top left, clockwise. Null when it isn't a plain four-sided shape. */
function order(q) {
  const c = { x: q.reduce((n, p) => n + p.x, 0) / 4, y: q.reduce((n, p) => n + p.y, 0) / 4 }, s = [...q].sort((a, b) => Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x));
  for (let i = 0; i < 4; i++) { const a = s[i], b = s[(i + 1) % 4], d = s[(i + 2) % 4]; if ((b.x - a.x) * (d.y - b.y) - (b.y - a.y) * (d.x - b.x) <= 0) return null; }
  let first = 0, low = Infinity;
  s.forEach((p, i) => { if (p.x + p.y < low) { low = p.x + p.y; first = i; } });
  return [0, 1, 2, 3].map((i) => s[(first + i) % 4]);
}

/** What to do with a new picture. quad: 0 to 1 of it, or null for all of it. ask: the person has a look at the corners.
    A clean page (a scan, a screenshot) goes in whole: a box printed on it is not a sheet. */
export function readPhoto(data, W, H) {
  const got = findPaper(data, W, H), clean = whiteEdge(data, W, H);
  if (clean && !(got && got.sure >= SURE && got.gain > 3)) return { quad: null, ask: false, guess: null };
  if (!got || got.sure < 0.1) return { quad: null, ask: true, guess: null };
  const mid = { x: got.quad.reduce((n, p) => n + p.x, 0) / 4, y: got.quad.reduce((n, p) => n + p.y, 0) / 4 }, inner = 0.992; // a hair inside: no thread of table at the edge
  const quad = got.quad.map((p) => ({ x: Math.max(0, Math.min(1, (mid.x + (p.x - mid.x) * inner) / (W - 1))), y: Math.max(0, Math.min(1, (mid.y + (p.y - mid.y) * inner) / (H - 1))) }));
  return got.sure >= SURE ? { quad, ask: false, guess: quad } : { quad: null, ask: true, guess: quad };
}
