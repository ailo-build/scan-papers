// The form inside a PDF: its text boxes, ticks, choices and lists, filled in so that every reader shows them. Each box gets
// its own drawing (many readers only show that) and stays a real field that can still be read and changed.
import { PDFName, PDFDict, PDFHexString, PDFBool, PDFArray, PDFRef, StandardFonts } from '../../taller/vendor/pdf-lib.js';
import { plainLetters } from './text.js';

const N = (s) => PDFName.of(s);
const EDGE = 2, LINE = 1.2;

/** The size of the letters and the lines they take, so what is written always fits its box.
    wide(text) is its width with letters of size 1. */
export function fitText(text, { w, h, size = 0, multiline = false, comb = 0 }, wide) {
  const room = Math.max(4, w - EDGE * 2 - 2);
  if (comb) return { size: Math.max(4, Math.min(size || 12, h * 0.72, (w / comb) * 1.1)), lines: [text] };
  if (!multiline) {
    const line = text.replace(/\s*\n\s*/g, ' ');
    return { size: Math.max(3, Math.min(size || 12, h * 0.72, room / Math.max(0.01, wide(line)))), lines: [line] };
  }
  const wrap = (s) => text.split('\n').flatMap((par) => {
    const out = [];
    let row = '';
    for (const word of par.split(/(?<=\s)/)) {
      if (row && wide((row + word).trimEnd()) * s > room) { out.push(row); row = ''; }
      row += word;
      while (wide(row.trimEnd()) * s > room && row.length > 1) { let k = row.length - 1; while (k > 1 && wide(row.slice(0, k)) * s > room) k--; out.push(row.slice(0, k)); row = row.slice(k); }
    }
    return [...out, row];
  });
  let s = Math.min(size || 11, h * 0.72), lines = wrap(s);
  while (s > 4 && lines.length * s * LINE > h - EDGE * 2) { s -= 0.5; lines = wrap(s); }
  return { size: s, lines };
}

const nameOf = (field) => { try { return field.getName(); } catch { return ''; } };
const refOf = (doc, widget) => doc.context.getObjectRef(widget.dict)?.objectNumber;
const onState = (widget) => { const ap = widget.dict.lookup(N('AP')), n = ap instanceof PDFDict ? ap.lookup(N('N')) : null; return n instanceof PDFDict ? n.keys().find((k) => k !== N('Off')) : null; };

const inherited = (d, name) => { for (let k = d; k instanceof PDFDict; k = k.lookup(N('Parent'))) { const v = k.lookup(N(name)); if (v) return v; } return undefined; };
const nums = (a) => a?.asArray?.().map((n) => Number(String(n))) || [];
const n2 = (v) => String(Math.round(v * 1000) / 1000);
const paintOf = (c, big) => (c.length === 1 ? `${c.map(n2).join(' ')} ${big ? 'G' : 'g'}\n` : c.length === 3 ? `${c.map(n2).join(' ')} ${big ? 'RG' : 'rg'}\n` : c.length === 4 ? `${c.map(n2).join(' ')} ${big ? 'K' : 'k'}\n` : '');

/** What a box shows: its own background and border, and the text the way the screen showed it while it was typed. */
async function write(doc, widget, text, { font, wide, picture, multiline, comb, dict }) {
  const { context } = doc, r = widget.getRectangle(), look = widget.dict.lookup(N('MK')), turn = ((Number(String(look?.lookup?.(N('R')) ?? 0)) % 360) + 360) % 360;
  const [w, h] = turn % 180 ? [r.height, r.width] : [r.width, r.height], da = String((widget.dict.lookup(N('DA')) ?? inherited(dict, 'DA') ?? doc.catalog.lookup(N('AcroForm'))?.lookup?.(N('DA')))?.decodeText?.() ?? '');
  const size = Number(/([\d.]+)\s+Tf/.exec(da)?.[1] || 0), ink = /(?:[\d.]+\s+){1,4}(?:g|rg|k)\b/.exec(da)?.[0] || '0 g', align = Number(String(inherited(dict, 'Q') ?? 0));
  const fill = nums(look?.lookup?.(N('BG'))), edge = nums(look?.lookup?.(N('BC'))), thick = edge.length ? Number(String(widget.dict.lookup(N('BS'))?.lookup?.(N('W')) ?? 1)) : 0;
  const fit = fitText(text, { w, h, size, multiline, comb }, wide), resources = {};
  let out = `q\n${fill.length ? `${paintOf(fill)}0 0 ${n2(w)} ${n2(h)} re f\n` : ''}${thick ? `${paintOf(edge, true)}${n2(thick)} w ${n2(thick / 2)} ${n2(thick / 2)} ${n2(w - thick)} ${n2(h - thick)} re S\n` : ''}Q\n/Tx BMC\nq\n1 1 ${n2(w - 2)} ${n2(h - 2)} re W n\n`;
  if (text && plainLetters(text.replace(/\n/g, ' '))) {
    resources.Font = { Helv: font.ref };
    const put = (s, x, y) => `1 0 0 1 ${n2(x)} ${n2(y)} Tm ${font.encodeText(s)} Tj\n`, top = multiline ? h - EDGE - fit.size * 0.95 : (h - fit.size * 0.7) / 2;
    out += `BT\n${ink}\n/Helv ${n2(fit.size)} Tf\n`;
    if (comb) [...text].forEach((c, i) => { out += put(c, (w / comb) * (i + 0.5) - (wide(c) * fit.size) / 2, top); });
    else fit.lines.forEach((l, i) => { const s = l.trimEnd(), room = w - wide(s) * fit.size; if (s) out += put(s, align === 1 ? room / 2 : align === 2 ? room - EDGE - 1 : EDGE + 1, top - i * fit.size * LINE); });
    out += 'ET\n';
  } else if (text && picture) {
    resources.XObject = { Im: (await doc.embedPng(await picture({ text, w, h, ...fit, multiline, align }))).ref };
    out += `q ${n2(w)} 0 0 ${n2(h)} 0 0 cm /Im Do Q\n`;
  }
  const matrix = { 90: [0, 1, -1, 0, h, 0], 180: [-1, 0, 0, -1, w, h], 270: [0, -1, 1, 0, 0, w] }[turn] || [1, 0, 0, 1, 0, 0];
  widget.dict.set(N('AP'), context.obj({ N: context.register(context.stream(`${out}Q\nEMC`, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, w, h], Matrix: matrix, Resources: resources })) }));
}

/**
 * fields: { name, kind: 'text' | 'check' | 'radio' | 'choice', value, on, labels }
 *   on: the numbers of the widgets that are ticked; labels: what a choice shows, value: what it keeps (both lists)
 * picture({ text, w, h, size, lines, align }): a PNG for letters the built-in font lacks. Its shape is the box's.
 */
export async function fillForm(doc, fields, { picture } = {}) {
  if (!fields?.length) return;
  const form = doc.getForm(), font = await doc.embedFont(StandardFonts.Helvetica), all = form.getFields();
  if (form.hasXFA()) form.deleteXFA(); // its twin copy of the form would show the old values
  const wide = (s) => { try { return font.widthOfTextAtSize(s, 1); } catch { return s.length * 0.55; } };
  for (const f of fields) {
    const field = all.find((x) => nameOf(x) === f.name);
    if (!field) continue;
    const { dict } = field.acroField, widgets = field.acroField.getWidgets();
    if (f.kind === 'check' || f.kind === 'radio') {
      if (widgets.some((w) => !onState(w))) { try { field.updateAppearances(); } catch { /* it keeps the one it has */ } }
      let kept = N('Off');
      for (const w of widgets) { const state = f.on.includes(refOf(doc, w)) ? onState(w) : null; if (state) kept = state; w.dict.set(N('AS'), state || N('Off')); }
      dict.set(N('V'), kept);
      continue;
    }
    const shown = f.kind === 'choice' ? f.labels.join(', ') : f.value, flags = Number(String(inherited(dict, 'Ff') ?? 0)), list = f.kind === 'choice' && !(flags & (1 << 17));
    dict.delete(N('RV'));
    if (list) { // a list shows all its rows, with the chosen ones marked
      const before = [dict, ...widgets.map((w) => w.dict)].map((d) => [d, d.get(N('DA'))]);
      dict.set(N('V'), doc.context.obj(f.labels.map((x) => PDFHexString.fromText(x))));
      try { field.updateAppearances(font); } catch { /* it keeps the drawing it has */ } finally { for (const [d, v] of before) if (v) d.set(N('DA'), v); }
    } else for (const w of widgets) await write(doc, w, shown, { font, wide, picture, multiline: f.kind === 'text' && !!(flags & (1 << 12)), comb: f.kind === 'text' && flags & (1 << 24) ? Number(String(inherited(dict, 'MaxLen') ?? 0)) : 0, dict });
    if (f.kind === 'choice') dict.set(N('V'), f.value.length === 1 ? PDFHexString.fromText(f.value[0]) : doc.context.obj(f.value.map((s) => PDFHexString.fromText(s)))); else dict.set(N('V'), PDFHexString.fromText(f.value));
    dict.delete(N('I'));
    form.markFieldAsClean(field.ref);
  }
  // The ones nobody touched keep their drawing; the ones that never had one get it.
  const root = form.acroForm.dict;
  if (root.lookup(N('NeedAppearances')) === PDFBool.True) { for (const field of all) { try { if (field.needsAppearancesUpdate()) field.updateAppearances(font); form.markFieldAsClean(field.ref); } catch { /* as it came */ } } root.delete(N('NeedAppearances')); }
}

/** An empty box of the form under a signature would be drawn on top of it and hide it: the signature takes its place.
    at: { x1, y1, x2, y2 } in the page's own space. */
export function clearUnder(doc, page, at) {
  const annots = page.node.Annots();
  if (!annots) return;
  for (const ref of [...annots.asArray()]) {
    const w = doc.context.lookup(ref);
    if (!(w instanceof PDFDict) || w.get(N('Subtype')) !== N('Widget')) continue;
    const up = w.lookup(N('Parent')), top = up instanceof PDFDict ? up : w, get = (k) => w.lookup(N(k)) ?? top.lookup(N(k));
    const kind = get('FT'), value = get('V'), text = value?.decodeText?.() ?? '';
    if ((kind !== N('Tx') && kind !== N('Sig')) || (kind === N('Sig') ? value : text.trim())) continue;
    const r = w.lookup(N('Rect'))?.asArray?.().map((n) => doc.context.lookup(n)?.asNumber?.() ?? 0);
    if (r?.length !== 4) continue;
    const [x1, x2] = [Math.min(r[0], r[2]), Math.max(r[0], r[2])], [y1, y2] = [Math.min(r[1], r[3]), Math.max(r[1], r[3])];
    const over = Math.max(0, Math.min(x2, at.x2) - Math.max(x1, at.x1)) * Math.max(0, Math.min(y2, at.y2) - Math.max(y1, at.y1));
    if (over < 0.25 * Math.min((x2 - x1) * (y2 - y1), (at.x2 - at.x1) * (at.y2 - at.y1))) continue;
    const drop = (list, d) => { const i = list instanceof PDFArray ? list.asArray().findIndex((o) => doc.context.lookup(o) === d) : -1; if (i >= 0) list.remove(i); };
    drop(annots, w);
    // Out of its form too, with the parents that are left with nothing.
    for (let d = w, p; ; d = p) {
      p = d.lookup(N('Parent'));
      if (!(p instanceof PDFDict)) { drop(doc.catalog.lookup(N('AcroForm'))?.lookup?.(N('Fields')), d); break; }
      drop(p.lookup(N('Kids')), d);
      if (p.lookup(N('Kids'))?.size?.()) break;
    }
  }
}

/** After pages of another PDF are added, its form joins this one's. Two boxes with the same name would share what is written. */
export function adoptFields(doc, pages, tag) {
  const { context, catalog } = doc, tops = new Map();
  for (const page of pages) for (const ref of page.node.Annots()?.asArray() || []) {
    let r = ref, d = context.lookup(ref);
    if (!(d instanceof PDFDict) || d.get(N('Subtype')) !== N('Widget')) continue;
    while (d.get(N('Parent')) instanceof PDFRef && context.lookup(d.get(N('Parent'))) instanceof PDFDict) { r = d.get(N('Parent')); d = context.lookup(r); }
    if (r instanceof PDFRef && d.has(N('T'))) tops.set(r, d);
  }
  if (!tops.size) return;
  let form = catalog.lookup(N('AcroForm'));
  if (!(form instanceof PDFDict)) { form = context.obj({ Fields: [] }); catalog.set(N('AcroForm'), context.register(form)); }
  let fields = form.lookup(N('Fields'));
  if (!(fields instanceof PDFArray)) { fields = context.obj([]); form.set(N('Fields'), fields); }
  const names = new Set(fields.asArray().map((r) => context.lookup(r)?.lookup?.(N('T'))?.decodeText?.()));
  for (const [ref, d] of tops) {
    if (fields.asArray().includes(ref)) continue;
    const name = d.lookup(N('T')).decodeText();
    if (names.has(name)) d.set(N('T'), PDFHexString.fromText(`${name} ${tag}`));
    fields.push(ref);
  }
}
