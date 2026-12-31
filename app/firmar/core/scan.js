// A scanned page has no words or lines to ask for, only dots. This finds, in its picture, the lines to write on and the
// little squares to mark. It never moves anything: it only helps what the person places to sit on the line.

/**
 * gray: one byte per dot, W x H. dot: how many dots a point (1/72 in) takes.
 * Gives lines { x1, x2, y1, y2 } (y at each end: a scan is rarely straight) and squares { x, y, w, h }, in dots.
 */
export function scanPage(gray, W, H, dot) {
  const count = new Uint32Array(256);
  for (let i = 0; i < gray.length; i += 7) count[gray[i]]++;
  let paper = 255;
  for (let seen = 0, all = gray.length / 7; paper > 0 && seen < all * 0.3; paper--) seen += count[paper];
  const ink = paper * 0.72, dark = (x, y) => x >= 0 && y >= 0 && x < W && y < H && gray[y * W + x] < ink;
  const least = Math.round(7 * dot), open = [], done = [], runs = [];
  let live = [];
  for (let y = 0; y < H; y++) {
    const next = [];
    for (let x = 0, row = y * W; x < W; x++) {
      if (gray[row + x] >= ink) continue;
      const x1 = x;
      while (x < W && (gray[row + x] < ink || (x + 1 < W && gray[row + x + 1] < ink))) x++;
      const x2 = x - 1;
      if (x2 - x1 + 1 < 5 * dot) continue;
      if (x2 - x1 < 24 * dot) runs.push([x1, x2, y]);
      if (x2 - x1 + 1 < least) continue;
      // A slanted line comes in steps: each one starts where the last one ended, a dot up or down.
      const l = live.find((o) => y - o.last <= 2 && x1 <= o.x2 + 3 && x2 >= o.x1 - 3);
      if (l) { if (x1 < l.x1) { l.x1 = x1; l.y1 = y; } if (x2 > l.x2) { l.x2 = x2; l.y2 = y; } l.last = y; l.area += x2 - x1 + 1; l.top = Math.min(l.top, y); } else next.push({ x1, x2, y1: y, y2: y, top: y, last: y, area: x2 - x1 + 1 });
    }
    live = live.filter((o) => (y - o.last <= 2 ? true : (done.push(o), false))).concat(next);
  }
  done.push(...live);
  for (const l of done) {
    const long = l.x2 - l.x1 + 1;
    if (long < 40 * dot || l.area / long > 3.2 * dot || Math.abs(l.y2 - l.y1) > long * 0.05 + 2) continue; // thick, or a picture
    open.push({ x1: l.x1, x2: l.x2, y1: l.y1, y2: l.y2 });
  }
  const squares = [];
  for (const [x1, x2, y] of runs) {
    const n = x2 - x1 + 1;
    if (n < 6.5 * dot || n > 20 * dot || squares.some((q) => Math.abs(q.x - x1) < n && Math.abs(q.y - y) < n)) continue;
    const share = (len, at) => { let k = 0; for (let i = 0; i < len; i++) if (at(i)) k++; return k / len; };
    for (let h = Math.round(n * 0.8); h <= n * 1.25; h++) {
      if (share(n, (i) => dark(x1 + i, y + h) || dark(x1 + i, y + h + 1)) < 0.9) continue;
      if (share(h, (i) => dark(x1, y + i) || dark(x1 + 1, y + i) || dark(x1 - 1, y + i)) < 0.85 || share(h, (i) => dark(x2, y + i) || dark(x2 - 1, y + i) || dark(x2 + 1, y + i)) < 0.85) continue;
      // A round letter swells past its top: a square doesn't.
      if (share(h, (i) => dark(x1 - 4, y + i) || dark(x2 + 4, y + i)) > 0.15) continue;
      const pad = Math.max(2, Math.round(n * 0.22)), inner = n - pad * 2;
      let k = 0;
      for (let b = pad; b < h - pad; b++) for (let a = pad; a < pad + inner; a++) if (dark(x1 + a, y + b)) k++;
      if (k / Math.max(1, inner * (h - pad * 2)) < 0.06) squares.push({ x: x1, y, w: n, h: h + 1 });
      break;
    }
    if (squares.length > 200) break;
  }
  return { lines: open, squares };
}
