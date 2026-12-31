// Encuentra la hoja, la endereza y la limpia, y el PDF sale en orden y con su peso.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { readPhoto } from '../app/taller/core/find.js';
import { scan, bitsOf } from '../app/taller/core/clean.js';
import { moved, without, turned, changed, lookOf, Past, STEPS, lightest, readWork } from '../app/papeles/core/pages.js';
import { sheetFor, buildPdf } from '../app/papeles/core/build.js';
import { work } from '../app/papeles/worker.js';
import { PDFDocument, StandardFonts, degrees, PDFName } from '../app/taller/vendor/pdf-lib.js';

const leer = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const W = 270, H = 360, RECTO = [{ x: 45, y: 40 }, { x: 225, y: 52 }, { x: 236, y: 318 }, { x: 34, y: 306 }];
const dentro = (q, x, y) => q.every((a, i) => { const b = q[(i + 1) % 4]; return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0; });
/** Una foto: mesa con su grano, papel con renglones y sombra de lado a lado. */
function foto({ quad = RECTO, mesa = [96, 68, 44], papel = [228, 226, 220] } = {}) {
  const d = new Uint8ClampedArray(W * H * 4);
  let s = 7;
  const azar = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 8;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, en = quad && dentro(quad, x, y), tinta = en && y > 90 && y < 280 && y % 14 < 3 && x > 70 && x < 200, c = tinta ? [38, 44, 120] : en ? papel : mesa, k = 1 - 0.35 * (x / W), r = azar();
    for (let n = 0; n < 3; n++) d[i + n] = c[n] * k + r;
    d[i + 3] = 255;
  }
  return d;
}
const lejos = (a, b) => Math.max(...a.map((p, i) => Math.hypot(p.x * W - b[i].x, p.y * H - b[i].y)));

test('encuentra la hoja, con sombra y renglones, sin preguntar', () => {
  for (const mesa of [[96, 68, 44], [40, 44, 52], [30, 90, 70]]) {
    const r = readPhoto(foto({ mesa }), W, H);
    assert.equal(r.ask, false, String(mesa));
    assert.ok(lejos(r.quad, RECTO) < 5, `${mesa}: ${JSON.stringify(r.quad)}`);
  }
});
test('cuando no está segura pregunta: no recorta por su cuenta', () => {
  // Un papel blanco sobre una mesa casi igual, y otro que se sale de la foto.
  const parecida = readPhoto(foto({ mesa: [225, 223, 218] }), W, H);
  assert.ok(parecida.quad === null || lejos(parecida.quad, RECTO) < 5, JSON.stringify(parecida));
  const cortada = readPhoto(foto({ quad: [{ x: -40, y: 60 }, { x: 180, y: -50 }, { x: 330, y: 250 }, { x: 110, y: 420 }] }), W, H);
  if (cortada.quad) assert.ok(cortada.quad.every((p) => p.x >= -0.02 && p.x <= 1.02 && p.y >= -0.02 && p.y <= 1.02));
  // Solo la mesa: nada que recortar.
  assert.equal(readPhoto(foto({ quad: null }), W, H).quad, null);
});
test('un escaneo que ya es la hoja entera se queda entero y no pregunta', () => {
  const blanco = new Uint8ClampedArray(W * H * 4).fill(255);
  assert.deepEqual([readPhoto(blanco, W, H).quad, readPhoto(blanco, W, H).ask], [null, false]);
});
test('los cuatro acabados: fondo blanco, la tinta con su color, en gris o en blanco y negro', () => {
  const quad = RECTO.map((p) => ({ x: p.x / W, y: p.y / H }));
  for (const look of ['color', 'gray', 'bw', 'photo']) {
    const r = scan({ data: foto(), width: W, height: H }, { quad, look, most: 400, paper: 'letter' }), en = (x, y) => [...r.data.subarray((Math.round(y * r.height) * r.width + Math.round(x * r.width)) * 4).subarray(0, 3)];
    assert.ok(Math.max(r.width, r.height) <= 400, look);
    if (look === 'photo') continue;
    for (const [x, y] of [[0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95]]) assert.ok(Math.min(...en(x, y)) > 238, `${look} ${x},${y}: ${en(x, y)}`);
    let tinta = [255, 255, 255];
    for (let y = 0.2; y < 0.8; y += 0.002) if (en(0.5, y)[0] < tinta[0]) tinta = en(0.5, y);
    assert.ok(tinta[0] < 110, `${look}: ${tinta}`);
    if (look === 'color') assert.ok(tinta[2] > tinta[0] + 30, String(tinta)); else assert.ok(Math.abs(tinta[2] - tinta[0]) < 3, `${look}: ${tinta}`);
  }
});
test('blanco y negro va a un punto por bit y se puede volver a leer', () => {
  const w = 11, h = 3, d = new Uint8ClampedArray(w * h * 4).fill(255), negro = [0, 10, 12, 30];
  for (const i of negro) d.fill(0, i * 4, i * 4 + 3);
  const b = bitsOf(d, w, h), fila = Math.ceil(w / 8) + 1;
  assert.equal(b.length, fila * h);
  const antes = new Uint8Array(fila - 1), leidos = [];
  for (let y = 0; y < h; y++) { assert.ok([0, 2].includes(b[y * fila])); for (let i = 1; i < fila; i++) antes[i - 1] = b[y * fila] === 2 ? (antes[i - 1] + b[y * fila + i]) & 255 : b[y * fila + i]; for (let x = 0; x < w; x++) if (!((antes[x >> 3] >> (7 - (x & 7))) & 1)) leidos.push(y * w + x); }
  assert.deepEqual(leidos, negro);
  const { out } = work({ op: 'scan', data: foto(), width: W, height: H, quad: RECTO.map((p) => ({ x: p.x / W, y: p.y / H })), look: 'bw', most: 400, paper: 'letter', bits: true });
  assert.equal(inflateSync(out.bits).length, (Math.ceil(out.width / 8) + 1) * out.height);
});

const hojas = ['a', 'b', 'c', 'd'].map((id) => ({ id, src: 's' + id, kind: 'photo', look: 'color', turn: 0 }));
test('mover, borrar, girar y volver atrás', () => {
  const ids = (l) => l.map((p) => p.id).join('');
  assert.equal(ids(moved(hojas, 'a', 2)), 'bcad'); assert.equal(ids(moved(hojas, 'd', -5)), 'dabc'); assert.equal(ids(moved(hojas, 'a', 99)), 'bcda');
  assert.equal(moved(hojas, 'b', 1), hojas, 'en su mismo lugar no es un cambio');
  assert.equal(ids(without(hojas, ['a', 'c'])), 'bd');
  assert.deepEqual(turned(turned(hojas, ['b']), ['b']).map((p) => p.turn), [0, 2, 0, 0]); assert.equal(hojas[1].turn, 0, 'la lista de antes no cambia');
  assert.equal(lookOf(hojas), 'color'); assert.equal(lookOf(changed(hojas, ['a'], () => ({ look: 'bw' }))), '');
  const p = new Past(), dos = without(hojas, ['a']);
  p.note(hojas); assert.equal(p.undo(dos), hojas); assert.equal(p.redo(hojas), dos); assert.equal(p.redo(dos), dos);
});
test('con un peso máximo baja por pasos hasta caber, y dice cuando no cabe', async () => {
  const pasos = [], pesa = (n) => async (i) => { pasos.push(i); return new Uint8Array(Math.round(n * (STEPS[i].most / STEPS[0].most) ** 2 * (STEPS[i].quality / STEPS[0].quality))); };
  assert.equal((await lightest(0, pesa(9e6))).step, 0);
  const r = await lightest(2e6, pesa(5e6));
  assert.ok(r.fits && r.bytes.length <= 2e6 && r.step > 0);
  const no = await lightest(1000, pesa(5e6));
  assert.deepEqual([no.fits, no.step], [false, STEPS.length - 1]);
});
test('lo guardado a medias se revisa al volver', () => {
  assert.equal(readWork(null), null); assert.equal(readWork({ id: 'x', pages: [{ id: 1 }] }), null);
  const w = readWork({ id: 'x', name: 'n', pages: [{ id: 'a', src: 's', kind: 'photo', turn: 9, look: 'neon', quad: [{ x: 'a' }], ask: 1 }] });
  assert.deepEqual(w.pages, [{ id: 'a', src: 's', kind: 'photo', n: 0, turn: 0, look: 'color', quad: null, guess: null, ask: true }]);
});

test('el tamaño de la hoja: el del papel, el que se pida, o la forma de un recibo', () => {
  assert.deepEqual(sheetFor({ width: 1000, height: 1294, known: 'letter' }), [612, 792]);
  assert.deepEqual(sheetFor({ width: 1294, height: 1000, known: 'letter' }), [792, 612]);
  assert.deepEqual(sheetFor({ width: 500, height: 1500 }, 'a4'), [595.28, 841.89]);
  const [w, h] = sheetFor({ width: 500, height: 1500 });
  assert.ok(Math.abs(h - 792) < 0.01 && Math.abs(w - 264) < 0.01);
});
async function ajeno() {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 4; i++) { const p = d.addPage([612, 792]); p.drawText('Hoja ' + i, { x: 80, y: 700, size: 30, font: f }); if (i === 3) p.setRotation(degrees(90)); if (i === 2) { const c = d.getForm().createTextField('dato'); c.setText('lleno'); c.addToPage(p, { x: 80, y: 500, width: 200, height: 24 }); } }
  return d.save();
}
test('saca, ordena y gira páginas de otro PDF sin convertirlas en foto, y conserva su formulario', async () => {
  const bytes = await ajeno(), bits = work({ op: 'scan', data: foto(), width: W, height: H, quad: RECTO.map((p) => ({ x: p.x / W, y: p.y / H })), look: 'bw', most: 400, paper: 'letter', bits: true }).out;
  const out = await PDFDocument.load(await buildPdf([{ pdf: 'k', n: 2, turn: 1 }, { photo: { bits: bits.bits, width: bits.width, height: bits.height, known: 'letter' }, turn: 0 }, { pdf: 'k', n: 1, turn: 0 }], { k: { bytes, password: '' } }, { title: 'Mis papeles' }), { updateMetadata: false });
  assert.equal(out.getPageCount(), 3); assert.equal(out.getTitle(), 'Mis papeles');
  assert.equal(out.getPage(0).getRotation().angle, 180);
  assert.deepEqual(out.getForm().getFields().map((f) => [f.getName().replace(/.*\./, ''), f.getText()]), [['dato', 'lleno']]);
  const im = out.context.enumerateIndirectObjects().map(([, o]) => o).find((o) => o.dict?.get(PDFName.of('Subtype'))?.toString() === '/Image');
  assert.equal(im.dict.get(PDFName.of('BitsPerComponent')).toString(), '1');
  const a4 = await PDFDocument.load(await buildPdf([{ pdf: 'k', n: 2, turn: 0 }], { k: { bytes, password: '' } }, { sheet: 'a4' }));
  assert.deepEqual(['width', 'height'].map((k) => Math.round(a4.getPage(0).getSize()[k])), [595, 842], 'girada, sigue derecha en su hoja');
});

test('cada texto que usa existe', () => {
  const T = new Set(Object.keys(JSON.parse(leer('app/papeles/textos.json'))));
  const js = ['papeles.js', 'ui/camera.js'].map((f) => leer('app/papeles/' + f)).join('\n') + leer('app/taller/ui/corners.js');
  const usa = new Set([...js.matchAll(/\bt\(('[^)]*?'[^)]*?)[),]/g)].flatMap((m) => [...m[1].matchAll(/'([a-z0-9.-]+)'/gi)].map((x) => x[1])));
  for (const k of usa) assert.ok(T.has(k) || ['ok'].includes(k), 'falta ' + k);
});
