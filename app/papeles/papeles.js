// Photos of papers and pages of other PDFs, straight, clean and in order, in one light PDF. Everything happens on
// this device. The list of pages is in core/pages.js, the slow work in ui/desk.js and worker.js, the PDF in core/build.js.
import { h, $, casa, iconButton, toast, say, dialog, segment, pickFiles, download, canShare, weight } from '../taller/ui/dom.js';
import { icon } from '../taller/ui/icons.js';
import { t, loadTexts } from '../taller/ui/texts.js';
import { keep } from '../taller/ui/keep.js';
import { PHOTOS, isHeic } from '../taller/ui/photo.js';
import { paperOf, regionOf } from '../taller/ui/place.js';
import { corners, WHOLE } from '../taller/ui/corners.js';
import { Fail } from '../firmar/core/fail.js';
import { safeFileName, withSuffix } from '../firmar/core/text.js';
import { newId } from '../firmar/core/library.js';
import { at, moved, without, changed, turned, isPhoto, lookOf, Past, lightest, readWork } from './core/pages.js';
import { works } from './ui/store.js';
import { readFile, develop, finished, forget, quarter, canvas, drawn, toBlob, find, soon, drop } from './ui/desk.js';
import { openCamera } from './ui/camera.js';
import { draggable } from './ui/drag.js';

const usual = paperOf(regionOf(navigator.languages || [], Intl.DateTimeFormat().resolvedOptions().timeZone || ''));
const LOOKS = ['color', 'gray', 'bw', 'photo'], OPENS = 'application/pdf,.pdf,' + PHOTOS;
const app = $('#app'), coarse = matchMedia('(pointer: coarse)');
const touch = () => coarse.matches;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.movimiento === 'nada';
let openPdf, mayChange, paint, buildPdf;
const motor = async () => { if (openPdf) return; ({ openPdf, mayChange, paint, buildPdf } = await import('./motor.js').catch((err) => { console.error(err); throw new Fail('NET'); })); };

/** What is open: { id, name, pages, files: Map, past, saved, kept, picked: Set | null, one: page id | null } */
let doc = null;
const own = () => keep.get('papers.settings', {});
const setOwn = (k, v) => keep.set('papers.settings', { ...own(), [k]: v });
const first = () => (LOOKS.includes(own().look) ? own().look : 'color');
const count = (n) => (n === 1 ? t('count.one') : t('count', { n }));

// ---- pictures of the pages ----
const minis = new Map(); // page id: { key, url }
const miniKey = (p) => JSON.stringify([p.src, p.n, p.quad, p.kind === 'photo' ? p.look : 0, p.turn]);
/** A page on a canvas. most: dots on its long side. */
async function picture(p, most) {
  const file = doc.files.get(p.src);
  if (p.kind === 'photo') { const big = most > 800, r = await develop(p, file, { most, usual, big }); return quarter(r.canvas, p.turn); }
  await motor();
  file.open ||= await openPdf(file.bytes, file.password || undefined);
  const page = await file.open.getPage(p.n + 1), v = page.getViewport({ scale: 1, rotation: (page.rotate + p.turn * 90) % 360 }), c = canvas(1, 1);
  await paint(page, c, v.width * (most / Math.max(v.width, v.height)), 1, false, p.turn * 90).done;
  page.cleanup();
  return c;
}
async function mini(p) {
  const key = miniKey(p), had = minis.get(p.id);
  if (had?.key === key) return had.url;
  const c = await picture(p, 440), url = URL.createObjectURL(await toBlob(c, 'image/jpeg', 0.82));
  c.width = 0;
  if (had) URL.revokeObjectURL(had.url);
  minis.set(p.id, { key, url });
  return url;
}
let near; // made with each list: the margin only counts inside the box that scrolls
const watch = (root) => { near?.disconnect(); near = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { near.unobserve(e.target); dress(e.target); } }, { root, rootMargin: '500px 0px' }); };
/** Puts its picture on a tile, once it is near the screen. */
async function dress(tile) {
  const p = doc?.pages.find((x) => x.id === tile.dataset.id);
  if (!p) return;
  const key = miniKey(p), had = minis.get(p.id);
  if (had?.key === key) return wear(tile, had.url);
  try { const url = await soon(1, () => { const now = doc?.pages.find((x) => x.id === p.id); if (!now || miniKey(now) !== key || !tile.isConnected) return ''; return mini(now); }); if (url) wear(tile, url); } catch (err) { if (err.code !== 'CANCELLED') console.warn(err); }
}
const wear = (tile, url) => { const im = $('img', tile); im.src = url; tile.classList.add('ready'); };
/** The usual size of each photo is made while nobody waits, so saving is quick. */
function ahead() {
  if (!doc) return;
  drop(5);
  const d = doc;
  for (const p of d.pages) if (isPhoto(p) && !p.ask) soon(5, () => (doc === d && d.pages.includes(p) ? finished(p, d.files.get(p.src), 0, usual) : null)).catch(() => {});
}

// ---- bringing papers in ----
const isPdf = (b) => { for (let i = 0; i < Math.min(b.length, 1024); i++) if (b[i] === 0x25 && b[i + 1] === 0x50 && b[i + 2] === 0x44 && b[i + 3] === 0x46) return true; return false; };
async function unlock(name, bytes) {
  for (let password = ''; ;) {
    try { const pdf = await openPdf(bytes, password || undefined); if (!(await mayChange(pdf))) { pdf.loadingTask.destroy(); throw new Fail('LOCKED_BY_AUTHOR'); } return { pdf, password }; } catch (err) {
      if (!/PASSWORD/.test(err.code)) throw err;
      if (err.code === 'BAD_PASSWORD') say(err);
      const input = h('input', { type: 'password', id: 'pw', autocomplete: 'off' });
      const ok = await dialog(t('password'), h('div', { class: 'field' }, h('label', { for: 'pw' }, t('password.of', { name })), input), [{ value: 'ok', label: t('password.go'), main: true }]);
      if (ok !== 'ok') throw new Fail('CANCELLED');
      password = input.value;
    }
  }
}
const start = (name) => { doc = { id: newId(), name, pages: [], files: new Map(), past: new Past(), saved: false, version: 0, kept: null, picked: null, one: null }; history.pushState({ papers: true }, ''); $('#toast')?.remove(); frame(); };
/** One file as pages. Gives the new pages. */
async function pagesOf(file) {
  if (!file.getContext) {
    const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
    if (!head.length) throw new Fail('EMPTY');
    if (isPdf(head)) {
      await motor();
      const bytes = new Uint8Array(await file.arrayBuffer()), { pdf, password } = await unlock(file.name, bytes), src = newId();
      doc.files.set(src, { id: src, kind: 'pdf', bytes, password, open: pdf, name: file.name });
      return Array.from({ length: pdf.numPages }, (_, n) => ({ id: newId(), src, kind: 'pdf', n, turn: 0, look: 'color', quad: null, guess: null, ask: false }));
    }
    if (!/^image\//.test(file.type) && !isHeic(file)) throw new Fail('NOT_PDF');
  }
  const { seen, ...got } = await readFile(file).catch((err) => { console.warn(err); throw new Fail(navigator.onLine === false && isHeic(file) ? 'NET' : 'DAMAGED'); }), src = newId();
  doc.files.set(src, { id: src, kind: 'photo', ...got });
  return [{ id: newId(), src, kind: 'photo', n: 0, turn: 0, look: lookOf(doc.pages) || first(), quad: seen.quad, guess: seen.guess, ask: seen.ask }];
}
let coming = Promise.resolve(), left = 0, whole = 0;
/** Photos and PDFs at the end of the list, one by one: each shows up as soon as it is ready. */
function add(files) {
  if (!files.length) return coming;
  left += files.length; whole += files.length;
  working();
  for (const f of files) coming = coming.then(async () => {
    try {
      if (!doc) return;
      const d = doc, fresh = await pagesOf(f);
      if (doc !== d) return;
      if (d.pages.length || d.past.back.length) d.past.note(d.pages);
      d.pages = [...d.pages, ...fresh];
      if (d.name === t('name.default') && !d.pages.some(isPhoto) && f.name) d.name = safeFileName(f.name).replace(/\.pdf$/i, '');
      touched(fresh);
    } catch (err) { if (err.code !== 'CANCELLED') say(err); } finally { left--; if (!left) whole = 0; working(); }
  });
  return coming.then(() => { if (doc && !doc.pages.length && !left && !$('.taller .cam')) back(); });
}
function working() {
  casa().classList.toggle('busy', left > 0);
  const n = $('.working');
  if (n) { n.hidden = !left; n.textContent = left ? t('working', { n: whole - left + 1, all: whole }) : ''; }
}
async function load(files) {
  const list = [...files];
  if (!list.length) return;
  const fresh = !doc;
  if (fresh) start(t('name.default'));
  await add(list);
  // One photo we weren't sure about: the question comes right away.
  if (fresh && doc?.pages.length === 1 && doc.pages[0].ask) check([doc.pages[0].id]);
}
const browse = async () => load(await pickFiles({ accept: OPENS, multiple: true }));
async function shoot() {
  const fresh = !doc;
  if (fresh) start(t('name.default'));
  const n = await openCamera({ onShot: (c) => add([c]) });
  await coming;
  if (fresh && !n && doc && !doc.pages.length) back();
}
async function retake(id) {
  const use = async (f) => {
    const p = doc.pages.find((x) => x.id === id);
    if (!p) return;
    casa().classList.add('busy');
    try { const [q] = await pagesOf(f); if (q.kind !== 'photo') throw new Fail('NOT_PDF'); change(changed(doc.pages, [id], () => ({ src: q.src, quad: q.quad, guess: q.guess, ask: q.ask, turn: 0 }))); if (q.ask) check([id]); } catch (err) { say(err); } finally { casa().classList.remove('busy'); }
  };
  if (touch()) await openCamera({ one: true, onShot: use }); else { const [f] = await pickFiles({ accept: PHOTOS }); if (f) use(f); }
}

// ---- changing the list ----
function change(next) {
  if (next === doc.pages) return;
  doc.past.note(doc.pages);
  doc.pages = next;
  touched();
}
function touched() {
  doc.version++;
  doc.saved = false;
  if (doc.picked) doc.picked = new Set([...doc.picked].filter((id) => at(doc.pages, id) >= 0));
  draw();
  ahead();
  clearTimeout(wait);
  wait = setTimeout(keepDraft, 500);
}
const undo = () => { const was = doc.pages; doc.pages = doc.past.undo(was); if (was !== doc.pages) touched(); };
const redo = () => { const was = doc.pages; doc.pages = doc.past.redo(was); if (was !== doc.pages) touched(); };
function remove(ids) {
  change(without(doc.pages, ids));
  toast(ids.length === 1 ? t('removed.one') : t('removed', { n: ids.length }));
}

// ---- half-finished papers ----
let saving = Promise.resolve(), wait = 0;
const locked = (d = doc) => [...d.files.values()].some((f) => f.password);
function keepDraft() {
  clearTimeout(wait);
  const d = doc;
  if (!d || locked(d) || d.kept === d.version || !d.pages.length) return saving;
  const { version } = d, work = { id: d.id, name: d.name, updatedAt: Date.now(), saved: d.saved, pages: d.pages };
  return (saving = saving.then(async () => {
    for (const f of d.files.values()) {
      if (f.filed || !d.pages.some((p) => p.src === f.id)) continue;
      const { open, ...plain } = f;
      await works.file({ ...plain, work: d.id }).catch(async (err) => { if (!f.blob || err?.name === 'QuotaExceededError') throw err; await works.file({ ...plain, blob: await f.blob.arrayBuffer(), small: await f.small.arrayBuffer(), work: d.id }); }); // some browsers don't keep blobs
      f.filed = true;
    }
    await works.put(work);
    d.kept = version;
    d.lost = false;
  }).catch((err) => { console.warn(err); if (!d.lost && doc === d) toast(t('error.NO_ROOM'), 'error'); d.lost = true; }));
}
addEventListener('visibilitychange', () => { if (document.hidden) keepDraft(); });
addEventListener('pagehide', keepDraft);
async function goOn(work) {
  try {
    const files = await works.files(work.id), have = new Map(files.map((f) => [f.id, { ...f, filed: true, ...(f.kind === 'photo' && !(f.blob instanceof Blob) ? { blob: new Blob([f.blob], { type: 'image/jpeg' }), small: new Blob([f.small], { type: 'image/jpeg' }) } : {}) }]));
    const pages = work.pages.filter((p) => have.has(p.src));
    if (!pages.length) { await works.remove(work.id); throw new Fail('DAMAGED'); }
    start(work.name);
    Object.assign(doc, { id: work.id, pages, files: have, kept: 0 });
    draw();
    ahead();
  } catch (err) { say(err); if (!doc) home(); }
}
const back = () => history.back();
async function mayLeave() {
  if (!doc?.pages.length || doc.saved) return true;
  if (!locked()) { await keepDraft(); if (doc.kept === doc.version) return true; }
  return (await dialog(t('leave'), h('p', {}, t(locked() ? 'leave.what' : 'leave.room')), [{ value: '', label: t('leave.no') }, { value: 'ok', label: t('leave.yes'), main: true }])) === 'ok';
}
// The phone's own Back does the same as the arrow: it closes the panel, the page or the picking first, and then the papers.
addEventListener('popstate', async () => {
  if (!doc) return;
  const panel = $('.taller dialog[open]');
  if (panel || doc.one || doc.picked) {
    history.pushState({ papers: true }, '');
    if (panel) panel.close(''); else if (doc.one) closePage(); else pick(null);
    return;
  }
  if (!doc.out && !doc.saved && doc.pages.length && (locked() || doc.lost || doc.kept !== doc.version)) {
    history.pushState({ papers: true }, '');
    if (await mayLeave()) { doc.out = true; history.back(); }
    return;
  }
  const d = doc;
  doc = null;
  clearTimeout(wait);
  if (d.saved || !d.pages.length) saving = saving.then(() => works.remove(d.id)).catch(() => {});
  for (const f of d.files.values()) f.open?.loadingTask.destroy();
  for (const m of minis.values()) URL.revokeObjectURL(m.url);
  minis.clear();
  forget();
  await saving;
  if (d.pages.length) $('#toast')?.remove(); // nothing came in: the reason stays in view
  if (!doc) home();
});

// ---- the screen with the pages ----
let grid;
function frame() {
  app.className = 'open';
  grid = h('ol', { class: 'pages' });
  draggable(grid, { can: () => !doc.picked && doc.pages.length > 1, onDrop: (id, place) => { const next = moved(doc.pages, id, place); if (next !== doc.pages) { change(next); told(id); } keep.set('papers.dragged', true); hint(); } });
  app.replaceChildren(
    h('header', { class: 'barra' }, iconButton('back', t('back'), back), h('h1', {}, ''), iconButton('undo', t('undo'), undo, { id: 'undo' }), iconButton('redo', t('redo'), redo, { id: 'redo' }), h('div', { class: 'choose-kit' })),
    h('div', { class: 'top-kit' }),
    h('div', { class: 'pages-box' }, h('p', { class: 'working', role: 'status', hidden: true }), grid, h('p', { class: 'hint soft small', hidden: true })),
    h('div', { class: 'sr', role: 'status', id: 'told' }),
    h('footer', { class: 'tools' }));
  watch($('.pages-box'));
  draw();
  working();
}
const told = (id) => { const n = at(doc.pages, id) + 1, s = $('#told'); if (s) s.textContent = t('moved', { n, all: doc.pages.length }); };
const hint = () => { const n = $('.hint'); if (!n) return; n.hidden = doc.pages.length < 2 || !!doc.picked || keep.get('papers.dragged', false); n.textContent = t(touch() ? 'drag' : 'drag.mouse'); };
function draw() {
  if (!doc || !grid) return;
  const { pages, picked } = doc, all = pages.length, have = new Map([...grid.children].map((n) => [n.dataset.id, n]));
  const tiles = pages.map((p, i) => {
    const tile = have.get(p.id) || h('li', { class: 'pg', data: { id: p.id } }, h('button', { type: 'button', class: 'pg-open', onclick: () => press(p.id) }, h('img', { alt: '', draggable: 'false' }), h('span', { class: 'pg-ask', 'aria-hidden': 'true' }, icon('crop'))), h('span', { class: 'pg-n', 'aria-hidden': 'true' })), b = $('.pg-open', tile), key = miniKey(p);
    b.setAttribute('aria-label', t(p.ask ? 'page.ask' : 'page', { n: i + 1, all }));
    if (picked) b.setAttribute('aria-pressed', String(picked.has(p.id))); else b.removeAttribute('aria-pressed');
    $('.pg-n', tile).textContent = i + 1;
    tile.classList.toggle('asks', p.ask);
    if (tile.dataset.key !== key) { tile.dataset.key = key; tile.fresh = true; }
    return tile;
  });
  const focus = document.activeElement?.closest?.('.pg');
  if (tiles.length !== grid.children.length || tiles.some((n, i) => n !== grid.children[i])) { grid.replaceChildren(...tiles); if (focus?.isConnected) $('.pg-open', focus).focus({ preventScroll: true }); }
  for (const tile of tiles) if (tile.fresh) { tile.fresh = false; near.unobserve(tile); near.observe(tile); }
  $('.barra h1').textContent = picked ? (picked.size === 0 ? t('choose.none') : picked.size === 1 ? t('chosen.one') : t('chosen', { n: picked.size })) : all ? count(all) : t('title');
  $('#undo').disabled = !doc.past.back.length;
  $('#redo').disabled = !doc.past.ahead.length;
  $('#undo').hidden = $('#redo').hidden = !!picked;
  $('.choose-kit').replaceChildren(...(picked ? [iconButton('pages', t('choose.all'), () => { doc.picked = new Set(doc.picked.size === all ? [] : pages.map((p) => p.id)); draw(); }), iconButton('x', t('choose.end'), () => pick(null))] : [iconButton('choose', t('choose'), () => pick([]), { disabled: !all })]));
  kits();
  hint();
  if (doc.one) { if (at(pages, doc.one) < 0) closePage(); else showPage(); }
}
const lookBar = (now, onpick) => h('div', { class: 'looks' }, (() => { const s = segment(t('look'), LOOKS.map((l) => [l, t(`look.${l}`)]), now, onpick); [...s.children].forEach((b, i) => { if (i > 1) b.setAttribute('aria-label', t(`look.${LOOKS[i]}.long`)); }); return s; })());
/** What is over the pages and under them. */
function kits() {
  const { pages, picked } = doc, asks = pages.filter((p) => p.ask), top = $('.top-kit'), tools = $('.tools'), some = picked ? [...picked] : [], ids = picked?.size ? some : pages.map((p) => p.id);
  const inView = pages.filter((p) => ids.includes(p.id));
  top.replaceChildren(...[
    asks.length && !picked && h('button', { type: 'button', class: 't-btn ask', onclick: () => check(asks.map((p) => p.id)) }, icon('crop'), asks.length === 1 ? t('ask.one') : t('ask.many', { n: asks.length })),
    inView.some(isPhoto) && lookBar(lookOf(inView), (l) => { if (!picked) setOwn('look', l); change(changed(doc.pages, ids, (p) => (isPhoto(p) ? { look: l } : {}))); }),
  ].filter(Boolean));
  if (picked) {
    const off = !picked.size;
    tools.replaceChildren(iconButton('turn', t('turn'), () => change(turned(doc.pages, some)), { disabled: off }), iconButton('trash', t('remove'), () => { const all = some.length === doc.pages.length; remove(some); if (all) pick(null); }, { disabled: off }),
      h('button', { type: 'button', class: 't-btn main', disabled: off, onclick: () => finish(doc.pages.filter((p) => picked.has(p.id))) }, icon('down'), t('only')));
  } else {
    tools.replaceChildren(...[touch() && iconButton('camera', t('add.camera'), shoot), iconButton(touch() ? 'image' : 'plus', t('add.files'), browse), h('button', { type: 'button', class: 't-btn main', disabled: !pages.length, onclick: () => finish(doc.pages) }, icon('down'), t('save'))].filter(Boolean));
  }
}
function pick(ids) { doc.picked = ids && new Set(ids); draw(); }
function press(id) {
  if (doc.picked) { if (doc.picked.has(id)) doc.picked.delete(id); else doc.picked.add(id); draw(); return; }
  openPage(id);
}

// ---- one page ----
let from = null;
function openPage(id) {
  doc.one = id;
  from = id;
  const view = h('section', { class: 'one', 'aria-label': t('page', { n: at(doc.pages, id) + 1, all: doc.pages.length }) }, h('header', { class: 'barra' }, iconButton('back', t('page.close'), closePage), h('h1', { 'aria-live': 'polite' }), iconButton('back', t('prev'), () => go(-1), { class: 'prev' }), iconButton('forth', t('next'), () => go(1), { class: 'next' }), iconButton('trash', t('remove'), () => drop1())),
    h('div', { class: 'one-stage' }, h('div', { class: 'one-sheet' })), h('div', { class: 'one-look' }), h('footer', { class: 'tools' }));
  for (const n of [...app.children]) n.inert = true;
  app.append(view);
  swipe($('.one-stage', view));
  showPage();
  $('.barra .ico', view).focus({ preventScroll: true });
}
const go = (d) => { const i = at(doc.pages, doc.one) + d; if (i >= 0 && i < doc.pages.length) { doc.one = doc.pages[i].id; showPage(); } };
function drop1() {
  const { one, pages } = doc, i = at(pages, one), next = pages[i + 1] || pages[i - 1];
  doc.one = next?.id || null;
  if (!next) closePage();
  remove([one]);
}
function closePage() {
  const id = doc.one || from;
  doc.one = null;
  $('.one')?.remove();
  drop(0);
  for (const n of [...app.children]) n.inert = false;
  const tile = [...grid.children].find((n) => n.dataset.id === id);
  tile?.scrollIntoView({ block: 'nearest' });
  $('.pg-open', tile || document.createElement('i'))?.focus({ preventScroll: true });
}
let shown = '';
function showPage() {
  const view = $('.one'), { pages, one } = doc, i = at(pages, one), p = pages[i];
  if (!view || !p) return;
  $('h1', view).textContent = t('page', { n: i + 1, all: pages.length });
  const alone = pages.length < 2, ends = [['.prev', !i], ['.next', i === pages.length - 1]];
  for (const [k, end] of ends) Object.assign($(k, view), { hidden: alone, disabled: end });
  const photo = isPhoto(p), step = (d) => () => { change(moved(doc.pages, one, i + d)); told(one); };
  $('.one-look', view).replaceChildren(...(photo ? [lookBar(p.look, (l) => change(changed(doc.pages, [one], () => ({ look: l }))))] : []));
  const held = document.activeElement?.closest?.('.one .tools') && document.activeElement.getAttribute('aria-label');
  $('.tools', view).replaceChildren(...[photo && iconButton('crop', t('crop'), () => check([one]), { class: p.ask ? 'hot' : '' }), iconButton('turn', t('turn'), () => change(turned(doc.pages, [one]))), iconButton('earlier', t('earlier'), step(-1), { disabled: !i }), iconButton('later', t('later'), step(1), { disabled: i === pages.length - 1 }), photo && iconButton(touch() ? 'camera' : 'image', t('retake'), () => retake(one))].filter(Boolean));
  if (held) [...$('.tools', view).children].find((b) => b.getAttribute('aria-label') === held)?.focus({ preventScroll: true });
  // First the small picture, right away; then the sharp one.
  const key = miniKey(p) + p.id, stage = $('.one-sheet', view);
  if (shown === key && stage.firstChild) return;
  shown = key;
  const quick = minis.get(p.id), im = h('img', { alt: t('page', { n: i + 1, all: pages.length }), draggable: 'false' });
  if (quick) { im.src = quick.url; im.className = quick.key === miniKey(p) ? '' : 'old'; stage.replaceChildren(im); } else stage.replaceChildren(h('div', { class: 'wait' }));
  drop(0);
  soon(0, async () => {
    if (doc?.one !== one || shown !== key) return;
    const c = await picture(p, Math.min(2000, Math.max(innerWidth, innerHeight) * Math.min(2, devicePixelRatio || 1)));
    if (doc?.one !== one || shown !== key) return;
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', t('page', { n: at(doc.pages, one) + 1, all: doc.pages.length }));
    stage.replaceChildren(c);
  }).catch((err) => { if (err.code !== 'CANCELLED') console.warn(err); });
}
function swipe(stage) {
  let x0 = 0, y0 = 0, id = null;
  stage.addEventListener('pointerdown', (e) => { if (e.isPrimary && !e.target.closest('button')) { id = e.pointerId; x0 = e.clientX; y0 = e.clientY; } });
  addEventListener('pointerup', function up(e) {
    if (!stage.isConnected) return removeEventListener('pointerup', up);
    if (e.pointerId !== id) return;
    id = null;
    const dx = e.clientX - x0;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - y0) * 1.5) go(dx < 0 ? 1 : -1);
  });
}

// ---- the corners ----
/** The person looks at the corners of these photos, one after another. */
async function check(ids) {
  for (const [k, id] of ids.entries()) {
    const p = doc?.pages.find((x) => x.id === id);
    if (!p) continue;
    const file = doc.files.get(p.src), im = await createImageBitmap(file.blob), full = drawn(im, 1600);
    im.close?.();
    const tool = corners(full, p.quad || p.guess || WHOLE(), { tall: innerHeight < 700 ? 0.42 : 0.49, wide: 520 });
    const again = iconButton('retry', t('sheet.found'), async () => { const got = await find(full); tool.show(full, got.guess || WHOLE()); });
    const ok = await dialog(`${t('sheet.title')}${ids.length > 1 ? ` ${k + 1} / ${ids.length}` : ''}`, [p.ask && h('p', { class: 'soft' }, t('sheet.what')), tool.el, h('div', { class: 'crop-kit' }, iconButton('whole', t('sheet.whole'), () => tool.show(full, WHOLE())), again)], [{ value: 'ok', label: t(k < ids.length - 1 ? 'sheet.next' : 'sheet.use'), main: true }]);
    full.width = 0;
    if (ok !== 'ok' || !doc) return;
    const quad = tool.quad, whole = quad.every((q, i) => Math.hypot(q.x - WHOLE()[i].x, q.y - WHOLE()[i].y) < 0.004);
    change(changed(doc.pages, [id], () => ({ quad: whole ? null : quad, ask: false })));
  }
}

// ---- the PDF ----
const SIZES = ['auto', 'letter', 'a4', 'legal'], LIMITS = [0, 1, 2, 5, 10];
async function finish(pages) {
  const part = pages.length < doc.pages.length, d = doc;
  const name = h('input', { type: 'text', id: 'file', maxlength: 140, autocomplete: 'off', value: part ? withSuffix(d.name, t('file.pages')).replace(/\.pdf$/i, '') : d.name });
  const size = h('select', { id: 'size' }, SIZES.map((s) => h('option', { value: s, selected: s === (own().size || 'auto') }, t(`size.${s}`)))), limit = h('select', { id: 'limit' }, LIMITS.map((n) => h('option', { value: n, selected: n === (own().limit || 0) }, n ? `${n} MB` : t('limit.none'))));
  const bar = h('i'), line = h('p', { class: 'weigh', role: 'status' }), load = h('div', { class: 'load' }, bar), over = h('p', { class: 'over', role: 'status', hidden: true });
  let made = null, turn = 0;
  const cover = h('div', { class: 'cover' });
  mini(pages[0]).then((url) => cover.replaceChildren(...[2, 1, 0].filter((k) => pages[k]).map((k) => h('img', { alt: '', data: { k }, ...(minis.get(pages[k].id) ? { src: minis.get(pages[k].id).url } : { src: url }) })))).catch(() => {});
  const fileOf = () => ({ name: `${safeFileName(name.value || t('name.default')).replace(/\.pdf$/i, '')}.pdf`, type: 'application/pdf' });
  const buttons = [];
  const make = async () => {
    const mine = ++turn;
    made = null;
    buttons.forEach((b) => { b.disabled = true; });
    load.hidden = false; over.hidden = true;
    line.textContent = t('save.making');
    try {
      await motor();
      const files = Object.fromEntries([...d.files].filter(([, f]) => f.kind === 'pdf'));
      const got = await lightest((own().limit || 0) * 1e6 * 0.99, async (step) => {
        const list = [];
        for (const [i, p] of pages.entries()) {
          if (mine !== turn) throw new Fail('CANCELLED');
          list.push(isPhoto(p) ? { photo: await soon(0.5, () => finished(p, d.files.get(p.src), step, usual)), turn: p.turn } : { pdf: p.src, n: p.n, turn: p.turn });
          bar.style.setProperty('transform', `scaleX(${(i + 1) / pages.length})`);
        }
        return buildPdf(list, files, { sheet: own().size || 'auto', usual, title: name.value });
      });
      if (mine !== turn) return;
      made = got.bytes;
      line.textContent = `${count(pages.length)} · ${weight(made.length)}`;
      over.hidden = got.fits;
      over.textContent = got.fits ? '' : t('limit.over', { weight: weight(made.length) });
      load.hidden = true;
      buttons.forEach((b) => { b.disabled = false; });
    } catch (err) { if (err.code !== 'CANCELLED') { line.textContent = ''; load.hidden = true; say(err.code ? err : new Fail('DAMAGED')); if (!err.code) console.error(err); } }
  };
  size.addEventListener('change', () => { setOwn('size', size.value); make(); });
  limit.addEventListener('change', () => { setOwn('limit', Number(limit.value)); make(); });
  const done = async () => { if (part) return; d.saved = true; d.name = name.value.trim() || d.name; d.version++; await keepDraft(); };
  const act = (fn) => async (e) => { if (!made) return; const b = e.currentTarget; b.disabled = true; try { await fn({ ...fileOf(), bytes: made }); } catch (err) { if (err.name !== 'AbortError') { console.error(err); say(new Fail('NO_ROOM')); } } finally { b.disabled = false; } };
  const probe = canShare([new File(['x'], 'a.pdf', { type: 'application/pdf' })]), phone = probe && touch();
  const save = act(async (f) => { download(f.bytes, f.name, f.type); await done(); $('.taller dialog[open]')?.close('ok'); toast(t('saved')); }), send = act(async (f) => { await navigator.share({ files: [new File([f.bytes], f.name, { type: f.type })] }); await done(); });
  const big = (ico, key, fn) => h('button', { type: 'button', class: 't-btn main', onclick: fn }, icon(ico), t(key));
  buttons.push(...[phone ? big('share', 'share', send) : big('down', 'save', save), phone ? iconButton('down', t('save'), save) : probe && iconButton('share', t('share'), send)].filter(Boolean));
  const panel = dialog(t('save'), [h('div', { class: 'made' }, cover, h('div', {}, line, load, over)), h('div', { class: 'field' }, h('label', { for: 'file' }, t('file.name')), name),
    h('div', { class: 'two' }, h('div', { class: 'field' }, h('label', { for: 'size' }, t('sheet.size')), size), h('div', { class: 'field' }, h('label', { for: 'limit' }, t('limit')), limit)), h('div', { class: 'acts' }, buttons)]);
  make();
  await panel;
  turn++;
  if (doc === d) ahead();
}

// ---- the first screen ----
function flourish() {
  // A tilted sheet on a table whose corners are found; then it is straight and white.
  const ns = 'http://www.w3.org/2000/svg', s = (tag, a, ...k) => { const e = document.createElementNS(ns, tag); for (const [x, v] of Object.entries(a)) e.setAttribute(x, v); e.append(...k); return e; };
  const rows = [[60, 60, 104, 12], [60, 96, 180, 7], [60, 116, 164, 7], [60, 136, 176, 7], [60, 176, 180, 7], [60, 196, 150, 7], [60, 216, 172, 7], [60, 262, 96, 7]];
  return s('svg', { viewBox: '0 0 300 360', class: 'show', 'aria-hidden': 'true' },
    s('g', { class: 'paper-turn' }, s('rect', { x: 34, y: 28, width: 232, height: 300, rx: 6, class: 'leaf' }), s('rect', { x: 34, y: 28, width: 232, height: 300, rx: 6, class: 'shade' }), ...rows.map(([x, y, width, height]) => s('rect', { x, y, width, height, rx: 3.5, class: 'line' })),
      s('path', { d: 'M34 28h232v300H34z', class: 'edge' }), ...[[34, 28], [266, 28], [266, 328], [34, 328]].map(([cx, cy]) => s('circle', { cx, cy, r: 11, class: 'dot' }))));
}
async function home() {
  app.className = 'home';
  const phone = touch(), go = phone ? shoot : browse;
  app.replaceChildren(h('div', { class: 'kit-tool' }, h('h1', {}, t('title')), iconButton('lock', t('privacy'), privacy)),
    h('div', { class: 'stage' }, h('div', { class: 'scene' }, flourish(), h('button', { type: 'button', class: 'add', 'aria-label': t(phone ? 'scan' : 'open'), title: t(phone ? 'scan' : 'open'), onclick: go }, icon(phone ? 'camera' : 'plus'))),
      h('div', {}, h('h2', {}, t(phone ? 'stage.touch' : 'stage.mouse')), h('p', {}, t('stage.private'))), phone && h('button', { type: 'button', class: 't-btn', onclick: browse }, icon('image'), t('open')), h('ul', { class: 'lines half', hidden: true })));
  const half = (await works.list().catch(() => [])).map(readWork).filter(Boolean), list = $('.half');
  if (!list || !half.length) return;
  list.replaceChildren(...half.map((d) => h('li', {}, h('button', { type: 'button', class: 'plain', onclick: () => goOn(d) }, icon('edit'), h('span', {}, `${t('resume', { name: d.name })} · ${count(d.pages.length)}`)), iconButton('trash', t('forget'), async () => { await works.remove(d.id); home(); }))));
  list.hidden = false;
}
const privacy = () => dialog(t('privacy'), [h('p', {}, t('privacy.site')), h('p', {}, t('privacy.kept'))]);
// While papers are open they take the whole screen; the bar of the page waits behind.
new MutationObserver(() => document.documentElement.classList.toggle('taller-lleno', app.classList.contains('open'))).observe(app, { attributes: true, attributeFilter: ['class'] });

await loadTexts(new URL('./textos.json', import.meta.url));
home();
addEventListener('idioma', () => { $('.taller dialog[open]')?.close(''); if (doc) { const { one } = doc; doc.one = null; shown = ''; frame(); if (one) openPage(one); } else home(); });
coarse.addEventListener('change', () => { if (doc) kits(); else home(); });
const over = (on) => casa().classList.toggle('over', on);
addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); over(true); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) over(false); });
addEventListener('drop', (e) => { e.preventDefault(); over(false); if (e.dataTransfer.files.length && !$('.taller dialog[open]')) load(e.dataTransfer.files); });
document.addEventListener('paste', (e) => { if (e.clipboardData?.files.length && !$('.taller dialog[open]')) load(e.clipboardData.files); });
addEventListener('keydown', (e) => {
  if (!doc || $('.taller dialog[open]') || e.target.closest?.('input, select')) return;
  const k = (e.ctrlKey || e.metaKey) && e.key.toLowerCase();
  if (k === 'z' || k === 'y') { e.preventDefault(); if (k === 'y' || e.shiftKey) redo(); else undo(); return; }
  if (doc.one) { if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); else if (e.key === 'Escape') closePage(); return; }
  if (e.key === 'Escape' && doc.picked) return pick(null);
  // On a tile: with Alt, the arrows move the page; Delete takes it out.
  const id = e.target.closest?.('.pg')?.dataset.id;
  if (!id) return;
  const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
  if (d && e.altKey) { e.preventDefault(); change(moved(doc.pages, id, at(doc.pages, id) + d)); told(id); } else if (d) { e.preventDefault(); const next = grid.children[at(doc.pages, id) + d]; if (next) $('.pg-open', next).focus(); } else if (e.key === 'Delete') { e.preventDefault(); const i = at(doc.pages, id); remove([id]); (grid.children[Math.min(i, grid.children.length - 1)]?.querySelector('.pg-open') || $('.barra .ico')).focus(); }
});
addEventListener('beforeunload', (e) => { if (doc?.pages.length && !doc.saved && (locked() || doc.kept !== doc.version)) { keepDraft(); e.preventDefault(); } });
