// The one PDF: photos as light pictures, pages of other PDFs as they were, with their text and their form.
import { PDFDocument, PDFName, degrees, pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject } from '../../taller/vendor/pdf-lib.js';
import { loadPdf, seenBox } from '../../firmar/core/sign.js';
import { adoptFields } from '../../firmar/core/form.js';
import { SHEETS } from '../../taller/core/clean.js';

/** The size of the sheet for a picture. sheet: auto, letter, a4 or legal. known: what the paper was, if anything. */
export function sheetFor({ width, height, known }, sheet = 'auto', usual = 'letter') {
  const lying = width > height, put = ([a, b]) => (lying ? [b, a] : [a, b]);
  if (SHEETS[sheet]) return put(SHEETS[sheet]);
  if (SHEETS[known] && known !== 'card') return put(SHEETS[known]);
  // A receipt or a card: its own shape, as big as fits on the usual sheet.
  const [W, H] = put(SHEETS[usual] || SHEETS.letter), k = Math.min(W / width, H / height);
  return [width * k, height * k];
}
/**
 * pages: { photo: { jpeg | bits, width, height, known }, turn } or { pdf: key, n, turn }. files: { key: { bytes, password } }.
 */
export async function buildPdf(pages, files = {}, { sheet = 'auto', usual = 'letter', title = '' } = {}) {
  const out = await PDFDocument.create(), taken = new Map();
  for (const key of new Set(pages.filter((p) => p.pdf).map((p) => p.pdf))) {
    const mine = pages.filter((p) => p.pdf === key), src = await loadPdf(files[key].bytes, files[key].password), copies = await out.copyPages(src, mine.map((p) => p.n));
    mine.forEach((p, i) => taken.set(p, copies[i]));
    taken.set(key, copies);
  }
  for (const p of pages) {
    if (p.pdf) {
      const page = out.addPage(taken.get(p));
      if (p.turn) page.setRotation(degrees((((page.getRotation().angle + p.turn * 90) % 360) + 360) % 360));
      if (SHEETS[sheet]) onSheet(page, sheet);
      continue;
    }
    const { photo } = p, [W, H] = sheetFor(photo, sheet, usual), page = out.addPage([W, H]), k = Math.min(W / photo.width, H / photo.height), w = photo.width * k, h = photo.height * k;
    const ref = photo.bits ? out.context.register(out.context.stream(photo.bits, { Type: 'XObject', Subtype: 'Image', Width: photo.width, Height: photo.height, ColorSpace: 'DeviceGray', BitsPerComponent: 1, Filter: 'FlateDecode', DecodeParms: out.context.obj({ Predictor: 15, Colors: 1, BitsPerComponent: 1, Columns: photo.width }) })) : (await out.embedJpg(photo.jpeg)).ref;
    page.node.setXObject(PDFName.of('Im1'), ref);
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(w, 0, 0, h, (W - w) / 2, (H - h) / 2), drawObject('Im1'), popGraphicsState());
    if (p.turn) page.setRotation(degrees(p.turn * 90));
  }
  let tag = 1;
  for (const [key, copies] of taken) if (typeof key === 'string') adoptFields(out, copies, tag++);
  if (title) out.setTitle(title);
  return out.save({ updateFieldAppearances: false });
}
/** A page of a PDF on another sheet: smaller or bigger as a whole, in the middle, with white around. */
function onSheet(page, sheet) {
  const box = seenBox(page), side = page.getRotation().angle % 180 !== 0, lying = side ? box.height > box.width : box.width > box.height, [a, b] = SHEETS[sheet], [W, H] = lying !== side ? [b, a] : [a, b], k = Math.min(W / box.width, H / box.height);
  if (Math.abs(W - box.width) < 2 && Math.abs(H - box.height) < 2) return;
  page.scaleContent(k, k);
  page.scaleAnnotations(k, k);
  const x = box.x * k - (W - box.width * k) / 2, y = box.y * k - (H - box.height * k) / 2;
  page.setMediaBox(x, y, W, H);
  for (const n of ['CropBox', 'BleedBox', 'TrimBox', 'ArtBox']) page.node.delete(PDFName.of(n));
}
