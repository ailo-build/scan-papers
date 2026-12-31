// Moving a page to another place in the grid. With a mouse, right away; with a finger, after holding it, so the list still scrolls.
const HOLD = 260;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.movimiento === 'nada';
/** grid: the list. can(): may it move now? onDrop(id, place). */
export function draggable(grid, { can, onDrop }) {
  let dragged = false;
  grid.addEventListener('pointerdown', (e) => {
    const tile = e.target.closest('.pg');
    if (!tile || !can() || e.button || !e.isPrimary) return;
    const touch = e.pointerType !== 'mouse', x0 = e.clientX, y0 = e.clientY;
    let ghost, timer = 0, x = x0, y = y0, roll = 0;
    const scroller = grid.closest('.pages-box') || grid;
    const lift = () => {
      const r = tile.getBoundingClientRect();
      ghost = tile.cloneNode(true);
      ghost.className = 'pg lift ready';
      ghost.setAttribute('aria-hidden', 'true');
      for (const [k, v] of Object.entries({ left: r.left, top: r.top, width: r.width, height: r.height })) ghost.style.setProperty(k, `${v}px`);
      grid.after(ghost);
      tile.classList.add('gone');
      dragged = true;
      navigator.vibrate?.(10);
      roll = requestAnimationFrame(scroll);
    };
    const scroll = () => {
      const r = scroller.getBoundingClientRect(), near = 70, d = y < r.top + near ? -(r.top + near - y) / 6 : y > r.bottom - near ? (y - r.bottom + near) / 6 : 0;
      if (d) { scroller.scrollTop += Math.max(-14, Math.min(14, d)); place(); }
      roll = requestAnimationFrame(scroll);
    };
    const place = () => {
      const over = document.elementsFromPoint(x, y).map((n) => n.closest?.('.pg:not(.lift)')).find((n) => n && n.parentElement === grid);
      if (!over || over === tile) return;
      const all = [...grid.children], was = new Map(all.map((n) => [n, n.getBoundingClientRect()]));
      if (all.indexOf(over) > all.indexOf(tile)) over.after(tile); else over.before(tile);
      if (!calm()) for (const [n, r] of was) { const now = n.getBoundingClientRect(); if (n !== tile && (now.left !== r.left || now.top !== r.top)) n.animate?.([{ transform: `translate(${r.left - now.left}px, ${r.top - now.top}px)` }, { transform: 'none' }], { duration: 170, easing: 'ease-out' }); }
    };
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      x = ev.clientX; y = ev.clientY;
      if (!ghost) {
        if (Math.hypot(x - x0, y - y0) < 8) return;
        if (touch) return end(ev);
        lift();
      }
      ghost.style.setProperty('transform', `translate(${x - x0}px, ${y - y0}px) scale(1.04)`);
      place();
    };
    const end = (ev) => {
      if (ev.pointerId !== undefined && ev.pointerId !== e.pointerId) return;
      clearTimeout(timer);
      cancelAnimationFrame(roll);
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      if (!ghost) return;
      ghost.remove();
      tile.classList.remove('gone');
      onDrop(tile.dataset.id, [...grid.children].indexOf(tile));
      setTimeout(() => { dragged = false; }, 60);
    };
    if (touch) timer = setTimeout(lift, HOLD);
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });
  // Always listening: Safari doesn't heed one that is added once the finger is down.
  grid.addEventListener('touchmove', (e) => { if (dragged && e.cancelable) e.preventDefault(); }, { passive: false });
  grid.addEventListener('dragstart', (e) => e.preventDefault());
  grid.addEventListener('contextmenu', (e) => { if (dragged || matchMedia('(pointer: coarse)').matches) e.preventDefault(); });
  // The tap that ends a move doesn't open the page.
  grid.addEventListener('click', (e) => { if (dragged) { e.stopPropagation(); e.preventDefault(); } }, true);
}
