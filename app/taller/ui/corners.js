// The four corners of a paper over its photo, to drag with a finger or move with the arrows.
import { h } from './dom.js';
import { t } from './texts.js';

const NS = 'http://www.w3.org/2000/svg';
export const WHOLE = () => [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
/** photo: a canvas. quad: 0 to 1, from the top left and clockwise. { el, quad, show(photo, quad) } */
export function corners(photo, first, { tall = 0.52, wide = 400 } = {}) {
  let full = photo, quad = first;
  const box = h('div', { class: 'crop' }), svg = document.createElementNS(NS, 'svg'), line = document.createElementNS(NS, 'polygon'), loupe = h('canvas', { class: 'loupe', width: 208, height: 208, hidden: true, 'aria-hidden': 'true' });
  svg.setAttribute('viewBox', '0 0 1 1');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(line);
  const dots = [0, 1, 2, 3].map((i) => {
    const b = h('button', { type: 'button', class: 'corner', 'aria-label': t('sheet.corner', { n: i + 1 }) });
    b.addEventListener('keydown', (e) => { const k = e.shiftKey ? 0.03 : 0.004, d = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, -k], ArrowDown: [0, k] }[e.key]; if (d) { e.preventDefault(); move(i, quad[i].x + d[0], quad[i].y + d[1]); } });
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.focus({ preventScroll: true });
      b.setPointerCapture(e.pointerId);
      const r = box.getBoundingClientRect(), dx = quad[i].x * r.width + r.left - e.clientX, dy = quad[i].y * r.height + r.top - e.clientY;
      const go = (ev) => { move(i, (ev.clientX + dx - r.left) / r.width, (ev.clientY + dy - r.top) / r.height); closer(i); };
      const end = () => { loupe.hidden = true; b.removeEventListener('pointermove', go); b.removeEventListener('pointerup', end); b.removeEventListener('pointercancel', end); };
      b.addEventListener('pointermove', go);
      b.addEventListener('pointerup', end);
      b.addEventListener('pointercancel', end);
      closer(i);
    });
    return b;
  });
  const right = (q) => q.every((a, i) => { const b = q[(i + 1) % 4], c = q[(i + 2) % 4]; return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) > 0.004; }); // never crossed or folded
  function move(i, x, y) { const next = quad.map((p, k) => (k === i ? { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) } : p)); if (right(next)) { quad = next; place(); } }
  function place() { line.setAttribute('points', quad.map((p) => `${p.x},${p.y}`).join(' ')); dots.forEach((b, i) => { b.style.setProperty('left', `${quad[i].x * 100}%`); b.style.setProperty('top', `${quad[i].y * 100}%`); }); }
  /** What the finger hides, bigger, on the other side. */
  function closer(i) {
    const { x, y } = quad[i], c = loupe.getContext('2d'), n = Math.max(full.width, full.height) / 9;
    loupe.hidden = false;
    loupe.style.setProperty('left', x < 0.5 ? 'auto' : '8px');
    loupe.style.setProperty('right', x < 0.5 ? '8px' : 'auto');
    c.fillStyle = '#0a131d';
    c.fillRect(0, 0, 208, 208);
    c.drawImage(full, x * full.width - n / 2, y * full.height - n / 2, n, n, 0, 0, 208, 208);
    c.strokeStyle = '#0a6cc4';
    c.lineWidth = 3;
    c.beginPath(); c.moveTo(104, 84); c.lineTo(104, 124); c.moveTo(84, 104); c.lineTo(124, 104); c.stroke();
  }
  function show(next = full, q = quad) {
    full = next; quad = q;
    const s = Math.min(1, 1200 / Math.max(full.width, full.height)), shown = h('canvas', { width: Math.max(1, Math.round(full.width * s)), height: Math.max(1, Math.round(full.height * s)) }), x = shown.getContext('2d'), k = Math.min(Math.min(innerWidth - 72, wide) / full.width, (innerHeight * tall) / full.height);
    x.imageSmoothingQuality = 'high';
    x.drawImage(full, 0, 0, shown.width, shown.height);
    box.style.setProperty('width', `${Math.round(full.width * k)}px`);
    box.style.setProperty('height', `${Math.round(full.height * k)}px`);
    box.replaceChildren(shown, svg, ...dots, loupe);
    place();
  }
  show();
  return { el: box, show, get quad() { return quad; } };
}
