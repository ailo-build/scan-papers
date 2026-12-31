// The hands of the tool: opens photos, hands the slow work to the worker, and keeps what comes back so nothing is done twice.
import { openPhoto } from '../../taller/ui/photo.js';
import { h } from '../../taller/ui/dom.js';
import { STEPS } from '../core/pages.js';

export const canvas = (width, height) => h('canvas', { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) });
export const sheetOf = (c) => c.getContext('2d', { willReadFrequently: true });
export const pixels = (c) => sheetOf(c).getImageData(0, 0, c.width, c.height);
export const toBlob = (c, type = 'image/jpeg', quality = 0.88) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('blob'))), type, quality));
/** A picture at a size, on white. */
export function drawn(im, most) { const w = im.width || im.videoWidth, tall = im.height || im.videoHeight, s = Math.min(1, most / Math.max(w, tall)), c = canvas(w * s, tall * s), x = sheetOf(c); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return c; }

// ---- the worker, or the page itself where there are none ----
let worker, able = typeof Worker === 'function', turn = 0, resting = 0;
const waiting = new Map();
const here = async (job) => (await import('../worker.js')).work(job).out;
function start() {
  worker = new Worker(new URL('../worker.js', import.meta.url), { type: 'module' });
  let ready = false;
  worker.onmessage = ({ data }) => {
    if (data.ready) { ready = true; return; }
    const w = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error) w?.no(new Error(data.error)); else w?.ok(data.out);
    clearTimeout(resting);
    if (!waiting.size) resting = setTimeout(() => { worker?.terminate(); worker = null; }, 60000);
  };
  worker.onerror = (e) => { e.preventDefault?.(); if (!ready) able = false; worker?.terminate(); worker = null; const all = [...waiting.values()]; waiting.clear(); all.forEach((w) => w.no(new Error('worker'))); };
}
/** make(): the job, with its dots. If the worker breaks it is made again and done on the page. */
async function away(make) {
  if (able) {
    try {
      if (!worker) start();
      const job = make();
      return await new Promise((ok, no) => { const id = ++turn; waiting.set(id, { ok, no }); worker.postMessage({ id, job }, [job.data.buffer]); });
    } catch (err) { console.warn(err); if (!worker) able = typeof Worker === 'function' && able; }
  }
  return here(make());
}
/** Where the paper is in a canvas or a video frame. */
export const find = (im) => { const c = drawn(im, 360); return away(() => { const p = pixels(c); return { op: 'find', data: p.data, width: c.width, height: c.height }; }); };

// ---- one thing at a time, what is on the screen first ----
const line = [];
let going = false;
export function soon(level, run) { return new Promise((ok, no) => { line.push({ level, run, ok, no }); if (!going) go(); }); }
async function go() {
  going = true;
  while (line.length) {
    line.sort((a, b) => a.level - b.level);
    const job = line.shift();
    try { job.ok(await job.run()); } catch (err) { job.no(err); }
    await new Promise((r) => setTimeout(r));
  }
  going = false;
}
export const drop = (level) => { for (let i = line.length - 1; i >= 0; i--) if (line[i].level === level) line.splice(i, 1)[0].no(Object.assign(new Error('dropped'), { code: 'CANCELLED' })); };

/** A new photo: kept at 2600 dots at most, with a small one to draw from, and where its paper is. */
export async function readFile(file) {
  const im = file.getContext ? file : await openPhoto(file), full = drawn(im, 2600), small = drawn(full, 900), seen = await find(small);
  im.close?.();
  const got = { blob: await toBlob(full, 'image/jpeg', 0.9), small: await toBlob(small, 'image/jpeg', 0.88), w: full.width, h: full.height, seen };
  full.width = small.width = 0;
  return got;
}
/** The page of a photo, flat and clean. big: from the photo itself; otherwise from the small one. */
export async function develop(page, file, { most, usual, bits = false, big = true }) {
  const im = await createImageBitmap(big ? file.blob : file.small), c = drawn(im, big ? 2600 : 900);
  im.close?.();
  const quad = page.quad || [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
  const r = await away(() => { const p = pixels(c); return { op: 'scan', data: p.data, width: c.width, height: c.height, quad, look: page.look, most, paper: usual, bits }; });
  const out = canvas(r.width, r.height);
  sheetOf(out).putImageData(new ImageData(r.data, r.width, r.height), 0, 0);
  c.width = 0;
  return { canvas: out, width: r.width, height: r.height, known: r.sheet, bits: r.bits };
}
export function quarter(c, turns) {
  if (!turns) return c;
  const side = turns % 2, out = canvas(side ? c.height : c.width, side ? c.width : c.height), x = out.getContext('2d');
  x.translate(out.width / 2, out.height / 2);
  x.rotate((turns * Math.PI) / 2);
  x.drawImage(c, -c.width / 2, -c.height / 2);
  return out;
}

// ---- finished pages, ready for the PDF ----
const done = new Map(); // page id: { key, photo }
const keyOf = (p, step) => JSON.stringify([p.src, p.quad, p.look, step]);
export async function finished(page, file, step, usual) {
  const key = keyOf(page, step), had = done.get(page.id);
  if (had?.key === key) return had.photo;
  const { most, quality } = STEPS[step], bw = page.look === 'bw';
  const r = await develop(page, file, { most: bw ? Math.max(1500, most) : most, usual, bits: bw });
  const photo = { width: r.width, height: r.height, known: r.known, ...(bw ? { bits: r.bits } : { jpeg: new Uint8Array(await (await toBlob(r.canvas, 'image/jpeg', page.look === 'photo' ? Math.min(0.9, quality + 0.06) : quality)).arrayBuffer()) }) };
  r.canvas.width = 0;
  // The light ones are for one file and are made again if they are needed: only the usual step stays.
  if (step === 0) done.set(page.id, { key, photo });
  return photo;
}
export const forget = () => { done.clear(); line.splice(0).forEach((j) => j.no(Object.assign(new Error('closed'), { code: 'CANCELLED' }))); };
