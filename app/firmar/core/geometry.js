// Where a mark goes. Marks keep their place as 0 to 1 of the page AS IT IS SEEN,
// from the top left, so zoom and screen size don't matter. Here that turns into
// the PDF's own space, which starts at the bottom left and may be rotated.

/** 0, 90, 180 or 270. */
export function normalizeRotation(deg) {
  const r = ((Math.round(Number(deg) / 90) * 90) % 360 + 360) % 360;
  return Number.isFinite(r) ? r : 0;
}

/** Size of the page as it is seen. box is the visible part (CropBox). */
export function displaySize(box, rotation) {
  const r = normalizeRotation(rotation);
  return r === 90 || r === 270
    ? { width: box.height, height: box.width }
    : { width: box.width, height: box.height };
}

/** From a seen point (PDF points, from the top left) to the PDF's own space. */
export function displayToUser(px, py, box, rotation) {
  const r = normalizeRotation(rotation);
  const { x: x0, y: y0, width: w, height: h } = box;
  switch (r) {
    case 90: return { u: x0 + py, v: y0 + px };
    case 180: return { u: x0 + w - px, v: y0 + py };
    case 270: return { u: x0 + w - py, v: y0 + h - px };
    default: return { u: x0 + px, v: y0 + h - py };
  }
}

/** The way back. */
export function userToDisplay(u, v, box, rotation) {
  const r = normalizeRotation(rotation);
  const { x: x0, y: y0, width: w, height: h } = box;
  switch (r) {
    case 90: return { px: v - y0, py: u - x0 };
    case 180: return { px: w - (u - x0), py: v - y0 };
    case 270: return { px: h - (v - y0), py: w - (u - x0) };
    default: return { px: u - x0, py: h - (v - y0) };
  }
}

/** A text of several lines: how tall it is next to one of a single line. Each line stands 1.2 letters under the one before,
    and the letters are 0.72 of a line's height. */
export const tallOf = (text) => 1 + (String(text || '').split('\n').length - 1) * 0.72 * 1.2;

/** Keeps a mark inside the page. */
export function clampRect(rect) {
  const n = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v) || 0));
  const w = n(rect.w, 0.005, 1);
  const h = n(rect.h, 0.005, 1);
  return { x: n(rect.x, 0, 1 - w), y: n(rect.y, 0, 1 - h), w, h };
}

/** What pdf-lib needs to draw a picture upright, as seen, inside this place. */
export function rectToPdf(rect, box, rotation) {
  const r = normalizeRotation(rotation);
  const size = displaySize(box, r);
  const c = clampRect(rect);
  const dx = c.x * size.width;
  const dy = c.y * size.height;
  const dw = c.w * size.width;
  const dh = c.h * size.height;
  const { u, v } = displayToUser(dx, dy + dh, box, r);
  return { x: u, y: v, width: dw, height: dh, rotate: r };
}

/** The largest size with the same shape that fits. */
export function fitInside(w, h, maxW, maxH) {
  if (!(w > 0 && h > 0)) return { width: maxW, height: maxH };
  const s = Math.min(maxW / w, maxH / h);
  return { width: w * s, height: h * s };
}
