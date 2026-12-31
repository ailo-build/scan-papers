// Puts pictures (signature, initials) and text (name, date) on the pages of a
// PDF and gives back a new PDF. All of it in memory, on this device.
import { PDFDocument, PDFDict, PDFName, PDFSignature, PDFRawStream, PDFArray, decodePDFRawStream, StandardFonts, rgb, degrees } from '../../taller/vendor/pdf-lib.js';
import { rectToPdf, displayToUser, displaySize, normalizeRotation, clampRect, tallOf } from './geometry.js';
import { Fail } from './fail.js';
import { openStates } from './states.js';
import { fillForm, clearUnder, adoptFields } from './form.js';

export async function loadPdf(bytes, password = '') {
  let doc;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false, password });
  } catch (err) {
    if (/password|encrypt/i.test(`${err?.message}`)) throw new Fail(password ? 'BAD_PASSWORD' : 'PASSWORD');
    throw new Fail('DAMAGED');
  }
  dropLock(doc);
  if (!doc.getPageCount()) throw new Fail('DAMAGED');
  return doc;
}
/** What a locked PDF leaves behind once it's open: its old index and its lock.
    Some readers would find them in the new file and take it for a locked one. */
function dropLock(doc) {
  const { context } = doc;
  for (const [ref, o] of [...context.enumerateIndirectObjects()]) {
    const own = o instanceof PDFDict ? o : o.dict, kind = String(own?.get?.(PDFName.of('Type')) || '');
    const index = kind === '/XRef' || kind === '/ObjStm' || (o.data instanceof Uint8Array && !own && new TextDecoder('latin1').decode(o.data.subarray(0, 600)).includes('/XRef'));
    if (index || (own && String(own.get(PDFName.of('Filter'))) === '/Standard' && own.has(PDFName.of('U')))) context.delete(ref);
  }
}
/** Does it already carry signatures made with a certificate? Changing the file breaks them. */
export function certified(doc) {
  try { return doc.getForm().getFields().some((f) => f instanceof PDFSignature && f.acroField.dict.has(PDFName.of('V'))); } catch { return false; }
}

/** Some programs leave the page moved or shrunk at the end of its drawing: without putting it back, the signature would land
    somewhere else, and in another size. */
function settle(doc, page) {
  page.node.normalize();
  const { context } = doc, own = page.node.Contents();
  const list = own instanceof PDFArray ? own.asArray().map((r) => context.lookup(r)) : own ? [own] : [];
  let text = '';
  try { for (const s of list) { let b = s instanceof PDFRawStream ? decodePDFRawStream(s).decode() : s.getUnencodedContents(); for (let i = 0; i < b.length; i += 8192) text += String.fromCharCode(...b.subarray(i, i + 8192)); text += '\n'; } } catch { return; }
  const { left, extra } = openStates(text);
  if (left || extra) page.node.wrapContentStreams(context.register(context.stream('q '.repeat(extra + 1))), context.register(context.stream('\n' + 'Q '.repeat(left + 1))));
}

/** The part of the page that is seen, as the readers work it out: the crop, without what falls outside the sheet. */
export function seenBox(page) {
  const four = (a) => { const v = a?.asArray?.().map((n) => page.doc.context.lookup(n)?.asNumber?.()); return v?.length === 4 && v.every(Number.isFinite) && v[0] !== v[2] && v[1] !== v[3] ? [Math.min(v[0], v[2]), Math.min(v[1], v[3]), Math.max(v[0], v[2]), Math.max(v[1], v[3])] : null; };
  const get = (f) => { try { return four(f()); } catch { return null; } };
  const m = get(() => page.node.MediaBox()) || [0, 0, 612, 792], c = get(() => page.node.CropBox()) || m;
  const b = [Math.max(m[0], c[0]), Math.max(m[1], c[1]), Math.min(m[2], c[2]), Math.min(m[3], c[3])], [x1, y1, x2, y2] = b[2] > b[0] && b[3] > b[1] ? b : m;
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

const color = (hex) => { const n = parseInt(/^#?([0-9a-f]{6})$/i.exec(hex || '')?.[1] || '1a2f8a', 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
const isPng = (b) => b[0] === 0x89 && b[1] === 0x50;
const isJpg = (b) => b[0] === 0xff && b[1] === 0xd8;

/**
 * marks: { page, rect: {x,y,w,h}, image: { bytes } } or { page, rect, text, color }.
 * turns: the quarters each page was turned, in degrees. fields: what was filled in of its own form (form.js). password: keeps the result locked with it.
 */
export async function signPdf(bytes, marks, { open, password, fields, picture, turns = [] } = {}) {
  const doc = await loadPdf(bytes, open);
  await fillForm(doc, fields, { picture });
  turns.forEach((n, i) => { const p = doc.getPage(i); if (n) p.setRotation(degrees((normalizeRotation(p.getRotation().angle) + n) % 360)); });
  const pages = doc.getPages(), pictures = new Map(), settled = new Set();
  let font;
  for (const mark of marks) {
    const page = pages[mark.page];
    if (!page) throw new Fail('DAMAGED');
    if (!settled.has(page)) { settled.add(page); settle(doc, page); }
    const box = seenBox(page), rotation = normalizeRotation(page.getRotation().angle), rect = clampRect(mark.rect), at = rectToPdf(rect, box, rotation);
    const see = displaySize(box, rotation), a = displayToUser(rect.x * see.width, rect.y * see.height, box, rotation), z = displayToUser((rect.x + rect.w) * see.width, (rect.y + rect.h) * see.height, box, rotation);
    clearUnder(doc, page, { x1: Math.min(a.u, z.u), y1: Math.min(a.v, z.v), x2: Math.max(a.u, z.u), y2: Math.max(a.v, z.v) });
    if (mark.image) {
      const b = mark.image.bytes;
      if (!isPng(b) && !isJpg(b)) throw new Fail('BAD_IMAGE');
      if (!pictures.has(b)) pictures.set(b, isPng(b) ? await doc.embedPng(b) : await doc.embedJpg(b));
      page.drawImage(pictures.get(b), { x: at.x, y: at.y, width: at.width, height: at.height, rotate: degrees(at.rotate) });
    } else if (mark.text) {
      font ??= await doc.embedFont(StandardFonts.Helvetica);
      const lines = mark.text.split('\n'), row = at.height / tallOf(mark.text), most = Math.max(0.01, ...lines.map((l) => font.widthOfTextAtSize(l, row * 0.72)));
      const size = Math.min(row * 0.72, (row * 0.72 * at.width) / most);
      lines.forEach((line, i) => {
        const p = displayToUser(rect.x * see.width, rect.y * see.height + (row + size * 0.7) / 2 + i * row * 0.72 * 1.2, box, rotation);
        if (line.trim()) page.drawText(line, { x: p.u, y: p.v, size, font, color: color(mark.color), rotate: degrees(rotation) });
      });
    }
  }
  doc.setModificationDate(new Date());
  if (password) doc.encrypt({ userPassword: password, ownerPassword: password, permissions: { printing: 'highResolution', modifying: true, annotating: true, fillingForms: true, copying: true, contentAccessibility: true, documentAssembly: true } });
  return doc.save({ updateFieldAppearances: false });
}

/** Several PDFs and pictures into one, in order. The first PDF keeps all it had: its form, its index, its name. */
export async function joinFiles(parts) {
  const out = parts[0]?.pdf ? await loadPdf(parts[0].pdf, parts[0].open) : await PDFDocument.create();
  for (const [i, part] of parts.entries()) {
    if (part.pdf) {
      if (!i) continue;
      const src = await loadPdf(part.pdf, part.open), pages = await out.copyPages(src, src.getPageIndices());
      for (const p of pages) out.addPage(p);
      adoptFields(out, pages, i + 1);
      continue;
    }
    const im = isPng(part.image) ? await out.embedPng(part.image) : await out.embedJpg(part.image);
    // A photo of a page becomes a page of the usual width.
    const width = im.width > im.height * 1.2 ? 792 : 612;
    out.addPage([width, (width * im.height) / im.width]).drawImage(im, { x: 0, y: 0, width, height: (width * im.height) / im.width });
  }
  return out.save({ updateFieldAppearances: false });
}
