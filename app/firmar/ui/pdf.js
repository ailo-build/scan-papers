// Shows PDF pages, with pdf.js.
import * as pdfjs from '../../taller/vendor/pdfjs/pdf.mjs';
import { Fail } from '../core/fail.js';
import { scanPage } from '../core/scan.js';
import { findSpots, findBoxes, drawnLines, dotted, busy, wordKind } from '../core/spots.js';

const base = new URL('../../taller/vendor/pdfjs/', import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.mjs`;

// pdf.js never asks again for a worker that didn't arrive, so it's brought here first.
let brought;
const bring = () => (brought ||= fetch(pdfjs.GlobalWorkerOptions.workerSrc).then((r) => { if (!r.ok) throw r; return r.arrayBuffer(); }).catch(() => { brought = null; throw new Fail('NET'); }));
export async function openPdf(bytes, password) {
  await bring();
  try {
    return await pdfjs.getDocument({ data: bytes.slice(), password, standardFontDataUrl: `${base}standard_fonts/`, cMapUrl: `${base}cmaps/`, cMapPacked: true, wasmUrl: `${base}wasm/`, iccUrl: `${base}iccs/`, isEvalSupported: false, enableXfa: false, verbosity: 0 }).promise;
  } catch (err) {
    if (err?.name === 'PasswordException') throw new Fail(password ? 'BAD_PASSWORD' : 'PASSWORD');
    throw new Fail('DAMAGED');
  }
}
/** Did its author close it to changes? Adding marks or filling it in counts as allowed. */
export async function mayChange(pdf) {
  const list = await pdf.getPermissions(), p = list && [...list];
  const { MODIFY_CONTENTS, MODIFY_ANNOTATIONS, FILL_INTERACTIVE_FORMS } = pdfjs.PermissionFlag;
  return !p || p.includes(MODIFY_CONTENTS) || p.includes(MODIFY_ANNOTATIONS) || p.includes(FILL_INTERACTIVE_FORMS);
}
/** Draws a page at a width in CSS pixels. Returns a function that stops it. */
export function paint(page, canvas, width, sharp = Math.min(3, devicePixelRatio || 1), filled = false, turn = 0) {
  const rotation = (page.rotate + turn) % 360, one = page.getViewport({ scale: 1, rotation });
  let scale = (width / one.width) * sharp;
  scale *= Math.min(1, Math.sqrt(14e6 / (one.width * one.height * scale * scale)));
  const viewport = page.getViewport({ scale, rotation }), next = document.createElement('canvas');
  next.width = Math.round(viewport.width);
  next.height = Math.round(viewport.height);
  const task = page.render({ canvas: next, canvasContext: next.getContext('2d', { alpha: false }), viewport, background: '#ffffff', annotationMode: filled ? pdfjs.AnnotationMode.ENABLE_STORAGE : pdfjs.AnnotationMode.ENABLE });
  // Drawn aside and swapped in whole, so zooming never flashes white.
  const done = task.promise.then(() => { canvas.width = next.width; canvas.height = next.height; canvas.getContext('2d').drawImage(next, 0, 0); next.width = 0; }, () => {});
  return { done, stop: () => task.cancel() };
}
/** A page to measure on. Some scans say they are the size of a stamp or of a door: those count as a letter-wide sheet, so a
    signature or a letter gets the size it would have on paper. */
export function sheetOf(page, turn = 0) {
  const rotation = (page.rotate + turn) % 360, v = page.getViewport({ scale: 1, rotation }), short = Math.min(v.width, v.height), k = short > 440 && short < 900 ? 1 : 612 / short;
  return k === 1 ? v : page.getViewport({ scale: k, rotation });
}
/** What a page asks for, as 0 to 1 of it: places (signature, name, a line with its label), the boxes of its own form, the lines
    to write on and the little squares to mark. */
export async function readPage(page, turn = 0) {
  const v = sheetOf(page, turn), size = { width: v.width, height: v.height };
  const seen = (x, y) => v.convertToViewportPoint(x, y);
  const texts = [];
  for (const it of (await page.getTextContent()).items) {
    if (!it.str?.trim()) continue;
    const [x, y] = seen(it.transform[4], it.transform[5]), [ax, ay] = seen(it.transform[4] + it.transform[0], it.transform[5] + it.transform[1]);
    if (ax - x < Math.abs(ay - y) * 4) continue; // lying down or upside down: it isn't the label of a line one can write on
    it.width *= v.scale * page.userUnit;
    const h = Math.hypot(it.transform[2], it.transform[3]) * v.scale * page.userUnit || 10, last = texts.at(-1);
    // Pieces of one line come apart; put them back together.
    if (last && Math.abs(last.y - y) < 1.5 && x - (last.x + last.w) < h * 0.6 && x >= last.x) { last.s += (x - (last.x + last.w) > h * 0.15 && !/\s$/.test(last.s) ? ' ' : '') + it.str; last.w = x + it.width - last.x; } else texts.push({ s: it.str, x, y, w: it.width, h });
  }
  const { lines, squares } = drawnLines(await page.getOperatorList({ annotationMode: pdfjs.AnnotationMode.DISABLE }), pdfjs.OPS, seen);
  const part = (r) => ({ x: r.x / size.width, y: r.y / size.height, w: r.w / size.width, h: r.h / size.height });
  const fields = [], signs = [];
  for (const a of await page.getAnnotations()) {
    if (!a.fieldType || a.hidden || a.pushButton) continue;
    const [x1, y1] = seen(a.rect[0], a.rect[1]), [x2, y2] = seen(a.rect[2], a.rect[3]), r = { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
    if (r.w < 3 || r.h < 3) continue;
    // What was typed in the form's own boxes counts as written.
    if (typeof a.fieldValue === 'string' && a.fieldType === 'Tx' && a.fieldValue.trim()) texts.push({ s: a.fieldValue, x: r.x, y: r.y + r.h - 4, w: r.w, h: Math.min(12, r.h) });
    if (a.fieldType === 'Sig') { if (r.w > 20 && r.h > 8 && !a.fieldValue) signs.push({ kind: 'signature', ...r }); continue; }
    const f = describe(a, r, texts);
    if (!f || a.readOnly) continue;
    // A box that says «Signature» is there to be signed, not typed in.
    const kind = f.kind === 'text' && !f.first ? wordKind(f.label.slice(0, 48)) : null;
    if (kind === 'signature' || kind === 'initials') { signs.push({ kind, ...r }); continue; }
    fields.push({ ...f, k: v.scale * page.userUnit, ...part(r) });
  }
  const inField = (s) => fields.some((f) => { const x = f.x * size.width, y = f.y * size.height; return s.x < x + f.w * size.width && s.x + s.w > x && s.y < y + f.h * size.height && s.y + s.h > y; });
  const spots = findSpots(texts, lines, size).filter((s) => !inField(s));
  for (const s of signs) if (!spots.some((o) => Math.abs(o.x - s.x) < 40 && Math.abs(o.y - s.y) < 40)) spots.push(s);
  const boxes = findBoxes(texts, squares).filter((s) => !inField(s));
  return { spots: spots.slice(0, 60).map((s) => ({ kind: s.kind, size: s.size, ...part(s) })), fields, boxes: boxes.map(part), rules: [...lines, ...dotted(texts)].filter((l) => !busy(texts, l)).map((l) => ({ x1: l.x1 / size.width, x2: l.x2 / size.width, y: l.y / size.height })), wordless: texts.length < 4 };
}
/** The lines and squares of a page that is only a picture, found in its dots. */
export async function scanned(page, turn = 0) {
  const v = sheetOf(page, turn), c = document.createElement('canvas');
  await paint(page, c, 1240, 1, false, turn).done;
  if (!c.width) return {};
  const { width: W, height: H } = c, d = c.getContext('2d').getImageData(0, 0, W, H).data, gray = new Uint8Array(W * H);
  for (let i = 0; i < gray.length; i++) gray[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 151 + d[i * 4 + 2] * 28) >> 8;
  c.width = 0;
  const { lines, squares } = scanPage(gray, W, H, W / v.width);
  return { rules: lines.map((l) => ({ x1: l.x1 / W, x2: l.x2 / W, y: l.y1 / H, y2: l.y2 / H })), boxes: squares.map((q) => ({ x: q.x / W, y: q.y / H, w: q.w / W, h: q.h / H })) };
}
/** One box of the form: what it is, what it holds and what it is for. */
function describe(a, r, texts) {
  const turn = a.checkBox || a.radioButton;
  const near = () => { // the words before it, or right above; a tick has them after
    const after = turn && texts.filter((t) => Math.abs(t.y - (r.y + r.h / 2 + 4)) < r.h / 2 + 5 && t.x - r.x - r.w > -3 && t.x - r.x - r.w < 40).sort((x, y) => x.x - y.x)[0];
    if (after) return after.s.trim().slice(0, 80);
    let best = '', far = Infinity;
    for (const t of texts) {
      const before = r.x - (t.x + t.w), row = Math.abs(t.y - (r.y + r.h / 2 + 4)), up = r.y - t.y;
      const d = before > -4 && before < 160 && row < r.h / 2 + 6 ? before + row : up > -2 && up < 16 && t.x < r.x + r.w && t.x + t.w > r.x ? 20 + up : Infinity;
      if (d < far) { far = d; best = t.s; }
    }
    return best.replace(/[\s:_.*]+$/, '').slice(0, 80);
  };
  const base = { id: a.id, name: a.fieldName, label: (!turn && (a.alternativeText || '').trim().slice(0, 120)) || near() || a.alternativeText || '', need: !!a.required };
  if (a.checkBox || a.radioButton) return { ...base, kind: a.checkBox ? 'check' : 'radio', on: a.checkBox ? a.exportValue : a.buttonValue, first: a.fieldValue || 'Off', keep: a.radioButton && !!(a.fieldFlags & (1 << 14)) };
  if (a.fieldType === 'Ch') { const list = [a.fieldValue].flat().filter((x) => typeof x === 'string' && x !== ''); return { ...base, kind: 'choice', combo: !!a.combo, many: !!a.multiSelect, options: a.options || [], first: list, size: a.defaultAppearanceData?.fontSize || 0, bg: a.backgroundColor }; }
  if (a.fieldType !== 'Tx' || a.password || a.fileSelect) return null;
  const { fontSize = 0, fontColor } = a.defaultAppearanceData || {}, asks = JSON.stringify(a.actions instanceof Map ? [...a.actions.values()] : a.actions || {});
  return { ...base, kind: 'text', first: typeof a.fieldValue === 'string' ? a.fieldValue : '', multiline: !!a.multiLine, comb: a.comb ? a.maxLen || 0 : 0, max: a.maxLen || 0, align: a.textAlignment || 0, size: fontSize, color: fontColor, bg: a.backgroundColor, date: /AFDate/.test(asks) ? /AFDate_\w+\("([^"]+)"/.exec(asks.replace(/\\"/g, '"'))?.[1] || 'x' : wordKind(base.label.slice(0, 48)) === 'date' ? 'x' : '' };
}
