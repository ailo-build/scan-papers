// Any picture the person has, ready to draw. An iPhone photo (HEIC) that this browser doesn't know goes through the
// converter's reader, and an SVG, which has no size of its own to unpack, is drawn first.
// An iPhone hands its photos over as JPG only when HEIC isn't asked for by name: the rest need the name to show them.
const APPLE = /iPhone|iPad|Macintosh/.test(globalThis.navigator?.userAgent || '');
export const PHOTOS = APPLE ? 'image/*' : 'image/*,.heic,.heif';
export const isHeic = (file) => /hei[cf]/i.test(file.type || '') || /\.hei[cf]$/i.test(file.name || '');
const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

/** An ImageBitmap or a canvas. Throws when nothing here can read it. */
export async function openPhoto(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (err) {
    if (isHeic(file)) { const { decodeHeic } = await import('../../convertir/engines/heic.js'); return decodeHeic(new Uint8Array(await file.arrayBuffer()), canvas); }
    if (!/svg/.test(file.type || '')) throw err;
  }
  const url = URL.createObjectURL(file), im = new Image();
  try {
    im.src = url;
    await im.decode();
    const w = im.naturalWidth || 600, h = im.naturalHeight || 600, s = 1600 / Math.max(w, h), c = canvas(Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)));
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}
