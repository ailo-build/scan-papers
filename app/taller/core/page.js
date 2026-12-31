// A photo of a paper turned into a page: where its corners are, how to flatten it, and how to even out the light.
// It works on plain pixels, on this device.

const near = (a, b, c, d) => { // where the line a-b meets the line c-d
  const k = (a.x - b.x) * (c.y - d.y) - (a.y - b.y) * (c.x - d.x);
  if (Math.abs(k) < 1e-6) return null;
  const p = a.x * b.y - a.y * b.x, q = c.x * d.y - c.y * d.x;
  return { x: (p * (c.x - d.x) - (a.x - b.x) * q) / k, y: (p * (c.y - d.y) - (a.y - b.y) * q) / k };
};
export const areaOf = (q) => Math.abs(q.reduce((n, a, i) => { const b = q[(i + 1) % q.length]; return n + a.x * b.y - b.x * a.y; }, 0)) / 2;

/**
 * The four corners of the paper, from the top left and clockwise, in a small picture (300 to 400 dots a side).
 * data: RGBA. Null when no paper stands out: a scan, a screenshot, a white table.
 */
export function findCorners(data, W, H) {
  // Paper is light and has little color: a wooden table can be as light as paper in the shade.
  const v = new Float32Array(W * H), soft = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) { const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], hi = Math.max(r, g, b); v[i] = Math.max(0, 0.3 * r + 0.59 * g + 0.11 * b - 0.8 * Math.max(0, hi - Math.min(r, g, b) - 25)); }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let n = 0, k = 0; for (let b = Math.max(0, y - 1); b <= Math.min(H - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(W - 1, x + 1); a++) { n += v[b * W + a]; k++; } soft[y * W + x] = n / k; }
  const count = new Float64Array(256);
  for (const n of soft) count[n | 0]++;
  let all = 0, sum = 0, best = 0, cut = 128, w0 = 0, s0 = 0;
  for (let i = 0; i < 256; i++) { all += count[i]; sum += i * count[i]; }
  for (let i = 0; i < 256; i++) { w0 += count[i]; s0 += i * count[i]; const w1 = all - w0; if (!w0 || !w1) continue; const d = s0 / w0 - (sum - s0) / w1, k = w0 * w1 * d * d; if (k > best) { best = k; cut = i; } }
  let pick = null;
  for (const f of [1, 0.85, 0.7, 1.15]) {
    const got = oneCut(soft, W, H, cut * f);
    if (got && (!pick || got.score > pick.score)) pick = got;
  }
  if (!pick) return null;
  const edge = Math.max(2, W * 0.012), rim = pick.quad.filter((c) => (c.x < edge || c.x > W - 1 - edge) && (c.y < edge || c.y > H - 1 - edge)).length;
  return rim === 4 ? null : pick.quad;
}
function oneCut(v, W, H, cut) {
  // The biggest light patch.
  const of = new Int32Array(W * H), queue = new Int32Array(W * H);
  let id = 0, big = 0, size = 0;
  for (let i = 0; i < W * H; i++) {
    if (of[i] || v[i] < cut) continue;
    of[i] = ++id;
    let a = 0, b = 1;
    queue[0] = i;
    while (a < b) { const k = queue[a++], x = k % W; for (const j of [x ? k - 1 : -1, x < W - 1 ? k + 1 : -1, k - W, k + W]) if (j >= 0 && j < W * H && !of[j] && v[j] >= cut) { of[j] = id; queue[b++] = j; } }
    if (b > size) { size = b; big = id; }
  }
  if (size < W * H * 0.12) return null;
  const left = new Int32Array(H).fill(-1), right = new Int32Array(H).fill(-1), top = new Int32Array(W).fill(-1), low = new Int32Array(W).fill(-1);
  let tl, tr, br, bl;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (of[y * W + x] !== big) continue;
    if (left[y] < 0) left[y] = x;
    right[y] = x;
    if (top[x] < 0) top[x] = y;
    low[x] = y;
    if (!tl || x + y < tl.x + tl.y) tl = { x, y };
    if (!tr || x - y > tr.x - tr.y) tr = { x, y };
    if (!br || x + y > br.x + br.y) br = { x, y };
    if (!bl || x - y < bl.x - bl.y) bl = { x, y };
  }
  // Each side again, as the line through the middle of its edge: a folded or rounded corner doesn't bend it.
  const fit = (pts) => {
    if (pts.length < 8) return null;
    let use = pts;
    for (let turn = 0; ; turn++) {
      const n = use.length, mx = use.reduce((s, p) => s + p.x, 0) / n, my = use.reduce((s, p) => s + p.y, 0) / n;
      let xx = 0, yy = 0, xy = 0;
      for (const p of use) { xx += (p.x - mx) ** 2; yy += (p.y - my) ** 2; xy += (p.x - mx) * (p.y - my); }
      const t = Math.atan2(2 * xy, xx - yy) / 2, d = { x: Math.cos(t), y: Math.sin(t) }, off = (p) => Math.abs((p.x - mx) * d.y - (p.y - my) * d.x);
      if (turn === 3) return [{ x: mx, y: my }, { x: mx + d.x, y: my + d.y }];
      const mid = [...use].map(off).sort((a, b) => a - b)[n >> 1], some = use.filter((p) => off(p) <= Math.max(0.8, mid * 2));
      if (some.length >= 8) use = some;
    }
  };
  const along = (a, b, across, edge) => { const out = [], from = across ? Math.min(a.x, b.x) : Math.min(a.y, b.y), to = across ? Math.max(a.x, b.x) : Math.max(a.y, b.y), len = to - from; for (let k = Math.round(from + len * 0.08); k < to - len * 0.08; k++) if (edge[k] >= 0) out.push(across ? { x: k, y: edge[k] } : { x: edge[k], y: k }); return out; };
  const T = fit(along(tl, tr, true, top)), R = fit(along(tr, br, false, right)), B = fit(along(bl, br, true, low)), L = fit(along(tl, bl, false, left));
  const keep = (p, old) => (p && Math.hypot(p.x - old.x, p.y - old.y) < W * 0.12 ? { x: Math.min(W - 1, Math.max(0, p.x)), y: Math.min(H - 1, Math.max(0, p.y)) } : old);
  const quad = [T && L ? keep(near(...T, ...L), tl) : tl, T && R ? keep(near(...T, ...R), tr) : tr, B && R ? keep(near(...B, ...R), br) : br, B && L ? keep(near(...B, ...L), bl) : bl];
  const area = areaOf(quad), full = size / Math.max(1, area);
  // Words leave holes, so a sheet is never full; a cat or a lamp fills its corners much worse.
  if (area < W * H * 0.15 || full < 0.72 || full > 1.12) return null;
  return { quad, score: Math.min(1, full) + 0.25 * (area / (W * H)) };
}

/** The size of the page that comes out: the shape of a known sheet when it is close to one. */
export function sheetSize(q, most = 2200) {
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), w = Math.max(d(q[0], q[1]), d(q[3], q[2])), h = Math.max(d(q[0], q[3]), d(q[1], q[2]));
  const shape = Math.max(w, h) / Math.min(w, h), known = [11 / 8.5, Math.SQRT2, 14 / 8.5].filter((k) => Math.abs(k / shape - 1) < 0.07).sort((a, b) => Math.abs(a - shape) - Math.abs(b - shape))[0] || shape;
  const long = Math.min(most, Math.max(w, h)), short = long / known;
  return w > h ? { width: Math.round(long), height: Math.round(short) } : { width: Math.round(short), height: Math.round(long) };
}
/** Eight numbers that take a dot of the page to its place in the photo. */
function homography(q, W, H) {
  const [a, b, c, d] = q, sx = a.x - b.x + c.x - d.x, sy = a.y - b.y + c.y - d.y, dx1 = b.x - c.x, dx2 = d.x - c.x, dy1 = b.y - c.y, dy2 = d.y - c.y, k = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / k, h = (dx1 * sy - sx * dy1) / k;
  return [(b.x - a.x + g * b.x) / W, (d.x - a.x + h * d.x) / H, a.x, (b.y - a.y + g * b.y) / W, (d.y - a.y + h * d.y) / H, a.y, g / W, h / H];
}
/** Flattens the paper: src { data, width, height } and its corners there, to a page of that size. */
export function flatten(src, quad, width, height) {
  const [a, b, c, d, e, f, g, h] = homography(quad, width, height), out = new Uint8ClampedArray(width * height * 4), { data, width: W, height: H } = src;
  for (let y = 0, o = 0; y < height; y++) for (let x = 0; x < width; x++, o += 4) {
    const k = 1 / (g * x + h * y + 1), u = Math.min(W - 1.001, Math.max(0, (a * x + b * y + c) * k)), v = Math.min(H - 1.001, Math.max(0, (d * x + e * y + f) * k));
    const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, i = (y0 * W + x0) * 4, j = i + W * 4;
    for (let n = 0; n < 3; n++) out[o + n] = (data[i + n] * (1 - fx) + data[i + 4 + n] * fx) * (1 - fy) + (data[j + n] * (1 - fx) + data[j + 4 + n] * fx) * fy;
    out[o + 3] = 255;
  }
  return out;
}
/** Paper white and ink dark, with its color, whatever shadow fell on it. Changes data in place. */
export function whiten(data, W, H) {
  const step = Math.max(8, Math.round(Math.max(W, H) / 90)), cw = Math.ceil(W / step), ch = Math.ceil(H / step), base = [0, 1, 2].map(() => new Float32Array(cw * ch)), list = [];
  // The paper around each spot: the light end of its dots, a little of the spots next to it, all blended.
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) for (let n = 0; n < 3; n++) {
    list.length = 0;
    for (let y = cy * step; y < Math.min(H, (cy + 1) * step); y += 2) for (let x = cx * step; x < Math.min(W, (cx + 1) * step); x += 2) list.push(data[(y * W + x) * 4 + n]);
    list.sort((a, b) => a - b);
    base[n][cy * cw + cx] = list[Math.floor(list.length * 0.85)] || 255;
  }
  const pass = (m, r, take) => { const out = new Float32Array(m.length); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const near = []; for (let b = Math.max(0, y - r); b <= Math.min(ch - 1, y + r); b++) for (let a = Math.max(0, x - r); a <= Math.min(cw - 1, x + r); a++) near.push(m[b * cw + a]); out[y * cw + x] = take(near); } return out; };
  const light = base.map((m) => pass(pass(m, 2, (l) => l.sort((a, b) => a - b)[Math.floor(l.length * 0.75)]), 2, (l) => l.reduce((a, b) => a + b, 0) / l.length));
  const curve = new Uint8ClampedArray(1025);
  for (let i = 0; i <= 1024; i++) { const t = Math.min(1, Math.max(0, (i / 1024 - 0.18) / (0.9 - 0.18))); curve[i] = 255 * t ** 1.15; }
  for (let y = 0, o = 0; y < H; y++) {
    const gy = Math.min(ch - 1, Math.max(0, y / step - 0.5)), y0 = gy | 0, y1 = Math.min(ch - 1, y0 + 1), fy = gy - y0;
    for (let x = 0; x < W; x++, o += 4) {
      const gx = Math.min(cw - 1, Math.max(0, x / step - 0.5)), x0 = gx | 0, x1 = Math.min(cw - 1, x0 + 1), fx = gx - x0;
      for (let n = 0; n < 3; n++) { const m = light[n], b = (m[y0 * cw + x0] * (1 - fx) + m[y0 * cw + x1] * fx) * (1 - fy) + (m[y1 * cw + x0] * (1 - fx) + m[y1 * cw + x1] * fx) * fy; data[o + n] = curve[Math.min(1024, (data[o + n] / Math.max(24, b)) * 1024) | 0]; }
    }
  }
}
/** Is it already a clean page? White all around its edge. */
export function whiteEdge(data, W, H) {
  let n = 0, k = 0;
  const see = (x, y) => { const i = (y * W + x) * 4; k++; if (Math.min(data[i], data[i + 1], data[i + 2]) > 232) n++; };
  for (let x = 0; x < W; x += 2) { see(x, 2); see(x, H - 3); }
  for (let y = 0; y < H; y += 2) { see(2, y); see(W - 3, y); }
  return n / k > 0.93;
}
