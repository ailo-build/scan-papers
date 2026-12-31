// Finds where a page asks for a signature, initials, a name or a date: a word
// that says so, next to a line to write on. It only suggests; nothing is placed.
const WORDS = [
  ['initials', /\b(iniciales?|initials?|r[uú]bricas?)\b/i],
  ['signature', /\b(firmas?|firmad[oa]|signatures?|signed|sign here|firme aqu[ií])\b/i],
  ['date', /\b(fecha|date|dated)\b/i],
  ['name', /\b(nombre( completo| y apellidos?)?|(full |printed? )?name|aclaraci[oó]n)\b/i],
];
export const wordKind = (s) => WORDS.find(([, re]) => re.test(s))?.[0] || null;

// Letters aren't all as wide: without knowing the font, this is close enough to tell where one of them stands.
const heft = (s) => { let n = 0; for (const c of s) n += /[\[\]()|.,:;'!ijlIft ]/.test(c) ? 0.29 : /[A-ZÁÉÍÓÚÑmwMW\u2610-\u2752]/.test(c) ? 0.72 : 0.55; return n; };
const spanOf = (t, i, len) => { const all = heft(t.s) || 1; return { x: t.x + (t.w * heft(t.s.slice(0, i))) / all, w: (t.w * heft(t.s.slice(i, i + len))) / all }; };
// «__ Yes  __ No»: a short line to put a mark on, not to write.
const TICK = /(?<!_)_{2,5}(?=\s*(?:s[ií]|yes|no)(?![\p{L}\p{N}_]))/giu;
/** Lines made of letters: «______», «............». */
export const dotted = (texts) => texts.flatMap((t) => [...t.s.replace(TICK, (m) => ' '.repeat(m.length)).matchAll(/_{4,}|\.{12,}/g)].map((m) => { const at = spanOf(t, m.index, m[0].length); return { x1: at.x, x2: at.x + at.w, y: t.y + t.h * 0.1, from: t, before: t.s.slice(0, m.index) }; }));
/** Is there something written on this line already? */
export const busy = (texts, l) => texts.some((t) => /[\p{L}\p{N}]/u.test(t.s) && !/_{4,}|\.{12,}/.test(t.s) && t.y > l.y - 10 && t.y < l.y + 2 && t.x + t.w > l.x1 + 4 && t.x < l.x2 - 4);

/**
 * @param {{ s, x, y, w, h }[]} texts  pieces of text, from the top left, y is the baseline
 * @param {{ x1, x2, y }[]} lines      drawn lines to write on
 * @returns {{ kind, x, y, w, h }[]}   in the same units, y is the top
 */
export function findSpots(texts, lines, size) {
  const rules = lines.filter((l) => l.x2 - l.x1 > 40 && l.x2 - l.x1 < size.width * 0.72).map((l) => ({ ...l }));
  rules.push(...dotted(texts));
  const labels = [];
  for (const t of texts) {
    const per = t.w / Math.max(1, t.s.length);
    // One piece of text may hold two labels: "Signature: ____  Date: ____".
    for (const part of t.s.matchAll(/[^_.:]{2,48}(?=[_.:]|$)/g)) {
      const s = part[0].trim();
      if (s.split(/\s+/).length > 6) continue; // a sentence that mentions it, not a label
      const kind = wordKind(s);
      if (kind) labels.push({ kind, colon: t.s[part.index + part[0].length] === ':', alone: s.length > t.s.trim().length - 2, x: t.x + (part.index + part[0].search(/\S/)) * per, w: s.length * per, y: t.y, h: t.h });
    }
  }
  const out = [], used = new Set();
  // Somebody already wrote there: a finished form asks for nothing more.
  const taken = (l) => busy(texts, l);
  const score = (l, r) => {
    const mid = (l.x + l.w / 2), across = mid > r.x1 - 12 && mid < r.x2 + 12;
    const below = l.y - l.h * 0.7 - r.y; // the label sits under the line
    if (across && below > -3 && below < l.h * 1.9) return below + 2;
    const gap = r.x1 - (l.x + l.w); // or before it, on the same line
    if (Math.abs(l.y - r.y) < l.h * 0.8 && gap > -4 && gap < 60) return Math.max(0, gap) / 4;
    const above = r.y - l.y; // or above it, with room to write
    if (l.x > r.x1 - 20 && l.x < r.x2 && above > l.h * 1.4 && above < 64) return 24 + above / 4;
    return Infinity;
  };
  const pairs = labels.flatMap((l) => rules.map((r) => ({ l, r, n: score(l, r) }))).filter((p) => p.n < Infinity).sort((a, b) => a.n - b.n);
  for (const { l, r } of pairs) { if (used.has(l) || used.has(r)) continue; used.add(l); used.add(r); if (!taken(r)) out.push({ ...place(l.kind, r.x1, r.y, r.x2 - r.x1), size: l.h }); }
  // A label with a colon and nothing after it: the room to its right.
  for (const l of labels) {
    if (used.has(l) || !l.colon || !l.alone) continue;
    const x = l.x + l.w + 8, wall = Math.min(size.width - 36, ...texts.filter((t) => t.s.trim() && Math.abs(t.y - l.y) < l.h * 0.6 && t.x > l.x + l.w + 2).map((t) => t.x - 6));
    if (wall - x > 70) out.push({ ...place(l.kind, x, l.y + 2, wall - x), size: l.h });
  }
  // «X______»: the usual way to say sign here.
  for (const r of rules) {
    if (used.has(r) || taken(r)) continue;
    const x = r.from ? /(^|\s{2})\s*[x✗×]\s*$/i.test(r.before) && r.from : texts.find((t) => /^\s*[x✗×]\s*$/i.test(t.s) && Math.abs(t.y - r.y) < t.h * 0.8 && r.x1 - (t.x + t.w) > -14 && r.x1 - (t.x + t.w) < 14);
    if (x) { used.add(r); out.push({ ...place('signature', r.x1, r.y, r.x2 - r.x1), size: x.h }); }
  }
  // Any other line with its label right before it: «Address: ______», or a gap to fill in the middle of a sentence.
  for (const r of rules) {
    if (used.has(r) || taken(r)) continue;
    const l = texts.find((t) => r.from === t || (Math.abs(t.y - r.y) < t.h * 0.8 && r.x1 - (t.x + t.w) > -4 && r.x1 - (t.x + t.w) < (/:\s*$/.test(t.s) ? 180 : 40) && !texts.some((o) => o !== t && Math.abs(o.y - r.y) < t.h * 0.8 && o.x > t.x + t.w && o.x < r.x1) && /[\p{L}\p{N}]/u.test(t.s) && t.s.trim().split(/\s+/).length < 9));
    // Or a short label under it, that isn't the inside of a table.
    const under = !l && texts.find((t) => { const down = t.y - t.h * 0.7 - r.y, mid = t.x + t.w / 2; return down > -3 && down < t.h * 1.2 && t.w < r.x2 - r.x1 + 12 && (Math.abs(t.x - r.x1) < 12 || Math.abs(mid - (r.x1 + r.x2) / 2) < 12) && /\p{L}{2}/u.test(t.s) && !/[_.]{3}/.test(t.s) && t.s.trim().split(/\s+/).length < 7 && !lines.some((o) => o.y > t.y - 1 && o.y < t.y + t.h && o.x1 < mid && o.x2 > mid); });
    if (l || under) out.push({ ...place('text', r.x1, r.y, r.x2 - r.x1), size: (l || under).h });
  }
  return out.map((s) => ({ ...s, x: Math.max(0, s.x), y: Math.max(0, s.y) })).sort((a, b) => a.y - b.y || a.x - b.x);
}
function place(kind, x, y, room) {
  const [w, h] = { signature: [170, 42], initials: [64, 32], date: [120, 17], name: [200, 17], text: [1e4, 17] }[kind];
  return { kind, x, y: y - h + (kind === 'signature' ? 5 : 0), w: Math.min(w, room), h };
}

/** The little squares to mark: drawn ones, and the ones written with letters: «[ ]», «☐». */
export function findBoxes(texts, squares) {
  const out = squares.filter((q) => !texts.some((t) => t.s.trim().length < 3 && t.x + t.w / 2 > q.x && t.x + t.w / 2 < q.x + q.w && t.y > q.y && t.y <= q.y + q.h + 1));
  for (const t of texts) {
    for (const m of t.s.matchAll(/\[\s{0,4}\]|\(\s{1,4}\)|[\u2610\u25a1\u25fb\u25a2\u274f\u2751]/g)) {
      const at = spanOf(t, m.index, m[0].length), w = Math.max(at.w, t.h * 0.7), x = at.x;
      if (!out.some((o) => Math.abs(o.x - x) < 6 && Math.abs(o.y + o.h - t.y) < 8)) out.push({ x, y: t.y - t.h * 0.78, w, h: t.h * 0.9 });
    }
  }
  for (const t of texts) for (const m of t.s.matchAll(TICK)) { const at = spanOf(t, m.index, m[0].length), w = Math.min(at.w, t.h); out.push({ x: at.x + (at.w - w) / 2, y: t.y - t.h * 0.78, w, h: t.h * 0.9 }); }
  return out;
}

/** Horizontal lines and thin boxes among the page's drawing orders (pdf.js), and the squares the size of a tick. */
export function drawnLines({ fnArray, argsArray }, OPS, toSeen) {
  const out = [], squares = [], stack = [];
  const square = (x, y, w, h) => { if (w >= 5 && w <= 22 && h >= 5 && h <= 22 && Math.abs(w - h) < 3 && !squares.some((q) => Math.abs(q.x - x) < 3 && Math.abs(q.y - y) < 3)) squares.push({ x, y, w, h }); };
  let m = [1, 0, 0, 1, 0, 0];
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  for (let i = 0; i < fnArray.length && out.length < 400 && squares.length < 300; i++) {
    const fn = fnArray[i], args = argsArray[i];
    if (fn === OPS.save) stack.push(m);
    else if (fn === OPS.restore) m = stack.pop() || m;
    else if (fn === OPS.transform) m = mul(m, args);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(m); if (args[0]) m = mul(m, args[0]); } else if (fn === OPS.paintFormXObjectEnd) m = stack.pop() || m;
    else if (fn === OPS.constructPath) {
      const b = args[2];
      if (!b || !Number.isFinite(b[0])) continue;
      const at = (x, y) => toSeen(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
      const [x1, y1] = at(b[0], b[1]), [x2, y2] = at(b[2], b[3]);
      if (Math.abs(y2 - y1) < 2.5 && Math.abs(x2 - x1) > 40) out.push({ x1: Math.min(x1, x2), x2: Math.max(x1, x2), y: (y1 + y2) / 2 });
      else square(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
    }
  }
  return { lines: out, squares };
}
