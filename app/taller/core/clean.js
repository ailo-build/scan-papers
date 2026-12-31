// A flat page made to look scanned: the light on the paper is worked out and taken away, whatever shadow fell on it. In color,
// in gray, or in pure black and white, one bit for each dot. It works on plain pixels, so it runs the same in a worker.
import { flatten } from './page.js';

export const LOOKS = ['color', 'gray', 'bw', 'photo'];
export const SHEETS = { letter: [612, 792], a4: [595.28, 841.89], legal: [612, 1008], card: [153, 242.65] };

/** How tall the sheet is for its width, looking at the corners as a phone sees them: a tilted page seems shorter than it is. */
export function trueShape(q, W, H) {
  const f = 0.8 * Math.max(W, H), [a, b, c, d] = q.map((p) => ({ x: (p.x - W / 2) / f, y: (p.y - H / 2) / f }));
  const sx = a.x - b.x + c.x - d.x, sy = a.y - b.y + c.y - d.y, dx1 = b.x - c.x, dx2 = d.x - c.x, dy1 = b.y - c.y, dy2 = d.y - c.y, k = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / k, h = (dx1 * sy - sx * dy1) / k;
  return Math.hypot(d.x - a.x + h * d.x, d.y - a.y + h * d.y, h) / Math.hypot(b.x - a.x + g * b.x, b.y - a.y + g * b.y, g);
}
/** The size in dots of the page that comes out, and which known sheet it is, if it is one. paper: the usual one where the person is. */
export function pageShape(q, W, H, { most = 2200, paper = 'letter' } = {}) {
  const tall = trueShape(q, W, H), shape = tall < 1 ? 1 / tall : tall, off = (k) => Math.abs((SHEETS[k][1] / SHEETS[k][0]) / shape - 1);
  const near = Object.keys(SHEETS).filter((k) => off(k) < 0.075).sort((a, b) => off(a) - off(b));
  const sheet = ['letter', 'a4'].includes(near[0]) && near.includes(paper) ? paper : near[0] || null, ratio = sheet ? SHEETS[sheet][1] / SHEETS[sheet][0] : shape;
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), have = Math.max(d(q[0], q[1]), d(q[3], q[2]), d(q[0], q[3]), d(q[1], q[2])), long = Math.max(40, Math.round(Math.min(most, have * 1.05))), short = Math.max(20, Math.round(long / ratio));
  return tall < 1 ? { width: long, height: short, sheet } : { width: short, height: long, sheet };
}

const BINS = 128;
/** The light on the paper, a value for each small square and color. */
function lightOn(data, W, H) {
  const step = Math.max(5, Math.round(Math.max(W, H) / 160)), cw = Math.ceil(W / step), ch = Math.ceil(H / step), n = cw * ch, base = [0, 1, 2].map(() => new Float32Array(n)), hist = new Uint32Array(BINS), jump = step > 12 ? 2 : 1;
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) for (let c = 0; c < 3; c++) {
    hist.fill(0);
    let all = 0;
    for (let y = cy * step; y < Math.min(H, (cy + 1) * step); y += jump) for (let x = cx * step; x < Math.min(W, (cx + 1) * step); x += jump) { hist[data[(y * W + x) * 4 + c] >> 1]++; all++; }
    let k = BINS - 1, left = all * 0.14;
    while (k > 0 && (left -= hist[k]) > 0) k--;
    base[c][cy * cw + cx] = k * 2 + 1;
  }
  // A dark block with paper around it is a heading or a picture, not a shadow: the light there is the one of its neighbors.
  const y = base[0].map((_, i) => 0.3 * base[0][i] + 0.59 * base[1][i] + 0.11 * base[2][i]), high = spread(y, cw, ch, 13, Math.max), wide = spread(y, cw, ch, 34, Math.max), hole = new Uint8Array(n);
  let holes = 0;
  for (let i = 0; i < n; i++) if (y[i] < high[i] * 0.43 || y[i] < 26) { hole[i] = 1; holes++; }
  // Neither is a gray patch that ends inside the page, like the photo on an ID: a shadow comes in from the side.
  const seen = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (seen[i] || y[i] >= wide[i] * 0.75) continue;
    const group = [i];
    let rim = false;
    seen[i] = 1;
    for (const k of group) { const x = k % cw; if (!x || x === cw - 1 || k < cw || k >= n - cw) rim = true; for (const j of [x ? k - 1 : -1, x < cw - 1 ? k + 1 : -1, k - cw, k + cw]) if (j >= 0 && j < n && !seen[j] && y[j] < wide[j] * 0.75) { seen[j] = 1; group.push(j); } }
    if (!rim && group.length > 8) for (const k of group) for (const j of [k, k - 1, k + 1, k - cw, k + cw]) if (j >= 0 && j < n && !hole[j]) { hole[j] = 1; holes++; }
  }
  if (holes < n * 0.6) for (let turn = 0; holes && turn < 90; turn++) {
    const next = [];
    for (let i = 0; i < n; i++) if (hole[i]) { let k = 0; const s = [0, 0, 0], x = i % cw; for (const j of [x ? i - 1 : -1, x < cw - 1 ? i + 1 : -1, i - cw, i + cw]) if (j >= 0 && j < n && !hole[j]) { k++; for (let c = 0; c < 3; c++) s[c] += base[c][j]; } if (k) next.push([i, s.map((v) => v / k)]); }
    if (!next.length) break;
    for (const [i, s] of next) { hole[i] = 0; holes--; for (let c = 0; c < 3; c++) base[c][i] = s[c]; }
  }
  const pass = (m, r, take) => { const out = new Float32Array(n), near = []; for (let b = 0; b < ch; b++) for (let a = 0; a < cw; a++) { near.length = 0; for (let v = Math.max(0, b - r); v <= Math.min(ch - 1, b + r); v++) for (let u = Math.max(0, a - r); u <= Math.min(cw - 1, a + r); u++) near.push(m[v * cw + u]); out[b * cw + a] = take(near); } return out; };
  return { step, cw, ch, light: base.map((m) => pass(pass(m, 1, (l) => l.sort((a, b) => a - b)[Math.floor(l.length * 0.7)]), 1, (l) => l.reduce((a, b) => a + b, 0) / l.length)) };
}
function spread(m, w, h, r, best) {
  const t = new Float32Array(m.length), out = new Float32Array(m.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = m[y * w + x]; for (let a = Math.max(0, x - r); a <= Math.min(w - 1, x + r); a++) v = best(v, m[y * w + a]); t[y * w + x] = v; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = t[y * w + x]; for (let b = Math.max(0, y - r); b <= Math.min(h - 1, y + r); b++) v = best(v, t[b * w + x]); out[y * w + x] = v; }
  return out;
}
const curveOf = (from, to, bend) => { const c = new Uint8ClampedArray(1025); for (let i = 0; i <= 1024; i++) { const t = Math.min(1, Math.max(0, (i / 1024 - from) / (to - from))); c[i] = Math.round(255 * t ** bend); } return c; };
const COLOR = curveOf(0.1, 0.9, 1.2), GRAY = curveOf(0.16, 0.88, 1.25);

/** Changes data (RGBA) in place. look: color, gray, bw or photo (as it came). */
export function clean(data, W, H, look = 'color') {
  if (look === 'photo') return data;
  const { step, cw, ch, light } = lightOn(data, W, H), col = [];
  for (let x = 0; x < W; x++) { const g = Math.min(cw - 1, Math.max(0, x / step - 0.5)), a = g | 0; col.push(a, Math.min(cw - 1, a + 1), g - a); }
  const soft = look === 'bw' ? new Float32Array(W * H) : null, rows = [0, 1, 2].map(() => new Float32Array(cw));
  for (let y = 0, o = 0; y < H; y++) {
    const gy = Math.min(ch - 1, Math.max(0, y / step - 0.5)), y0 = gy | 0, y1 = Math.min(ch - 1, y0 + 1), fy = gy - y0;
    for (let n = 0; n < 3; n++) for (let k = 0; k < cw; k++) rows[n][k] = light[n][y0 * cw + k] * (1 - fy) + light[n][y1 * cw + k] * fy;
    for (let x = 0, k = 0; x < W; x++, k += 3, o += 4) {
      const a = col[k], b = col[k + 1], f = col[k + 2];
      if (look === 'color') for (let n = 0; n < 3; n++) { const m = rows[n][a] * (1 - f) + rows[n][b] * f; data[o + n] = COLOR[Math.min(1024, (data[o + n] / Math.max(20, m)) * 1024) | 0]; } else {
        let v = 0;
        for (let n = 0; n < 3; n++) { const m = rows[n][a] * (1 - f) + rows[n][b] * f; v += [0.3, 0.59, 0.11][n] * Math.min(1, data[o + n] / Math.max(20, m)); }
        if (soft) soft[y * W + x] = v; else data[o] = data[o + 1] = data[o + 2] = GRAY[(v * 1024) | 0];
      }
    }
  }
  if (soft) inkOnly(soft, data, W, H);
  return data;
}
/** Ink or paper, nothing in between. Thin strokes get a little help and single dots of dust go. */
function inkOnly(v, data, W, H) {
  const ink = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, l = x ? i - 1 : i, r = x < W - 1 ? i + 1 : i, u = y ? i - W : i, d = y < H - 1 ? i + W : i, m = (v[l] + v[r] + v[u] + v[d]) / 4;
    ink[i] = v[i] * 1.7 - m * 0.7 < 0.66 ? 1 : 0;
  }
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
    const i = y * W + x;
    let on = ink[i];
    if (on && x && y && x < W - 1 && y < H - 1) { let n = 0; for (let b = -W; b <= W; b += W) n += ink[i + b - 1] + ink[i + b] + ink[i + b + 1]; if (n < 3) on = 0; }
    data[o] = data[o + 1] = data[o + 2] = on ? 0 : 255;
  }
}
/** One bit for each dot, the way a PDF wants it: rows with the «up» filter first, so they squeeze to very little. */
export function bitsOf(data, W, H) {
  const row = Math.ceil(W / 8), out = new Uint8Array(H * (row + 1)), was = new Uint8Array(row), now = new Uint8Array(row);
  for (let y = 0, o = 0; y < H; y++) {
    now.fill(0);
    for (let x = 0; x < W; x++) if (data[(y * W + x) * 4] > 127) now[x >> 3] |= 128 >> (x & 7);
    out[o++] = 2;
    for (let k = 0; k < row; k++) { out[o++] = now[k] - was[k]; was[k] = now[k]; }
  }
  return out;
}
/** Everything at once: a photo with its corners (0 to 1), out comes the page. turn: quarters clockwise. */
export function scan({ data, width: W, height: H }, { quad, look, most, paper }) {
  const at = quad.map((p) => ({ x: p.x * (W - 1), y: p.y * (H - 1) })), { width, height, sheet } = pageShape(at, W, H, { most, paper }), out = flatten({ data, width: W, height: H }, at, width, height);
  return { data: clean(out, width, height, look), width, height, sheet };
}
