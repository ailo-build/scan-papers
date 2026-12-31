// HEIC photos (iPhone and others), read with our own parser and the video
// decoder the device already has. We ship no HEVC decoder: where the browser
// has none, the photo can't be opened and we say so.
import { Fail } from '../core/fail.js';

const u16 = (b, i) => (b[i] << 8) | b[i + 1];
const u32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const tag = (b, i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
const uN = (b, i, n) => { let v = 0; for (let k = 0; k < n; k++) v = v * 256 + b[i + k]; return v; };

function* boxes(b, from = 0, to = b.length) {
  let i = from;
  while (i + 8 <= to) {
    let size = u32(b, i), head = 8;
    if (size === 1) { size = uN(b, i + 8, 8); head = 16; } else if (size === 0) size = to - i;
    if (size < head || i + size > to) return;
    yield { type: tag(b, i + 4), start: i + head, end: i + size };
    i += size;
  }
}

/** What is inside: the tiles in order, the grid, the turn and the decoder settings. */
export function parseHeic(b) {
  let meta = null;
  for (const x of boxes(b)) if (x.type === 'meta') meta = x;
  if (!meta) throw new Fail('DAMAGED');
  const types = new Map(), places = new Map(), refs = new Map(), props = [], links = new Map();
  let primary = 0, idat = 0;
  for (const x of boxes(b, meta.start + 4, meta.end)) {
    const v = b[x.start], p = x.start + 4;
    if (x.type === 'pitm') primary = v ? u32(b, p) : u16(b, p);
    else if (x.type === 'idat') idat = x.start;
    else if (x.type === 'iinf') {
      for (const e of boxes(b, p + (v ? 4 : 2), x.end)) { const ev = b[e.start]; if (ev < 2) continue; const id = ev === 2 ? u16(b, e.start + 4) : u32(b, e.start + 4); types.set(id, tag(b, e.start + (ev === 2 ? 8 : 10))); }
    } else if (x.type === 'iloc') {
      const offSize = b[p] >> 4, lenSize = b[p] & 15, baseSize = b[p + 1] >> 4, idxSize = v ? b[p + 1] & 15 : 0;
      let i = p + 2;
      const n = v < 2 ? u16(b, i) : u32(b, i);
      i += v < 2 ? 2 : 4;
      for (let k = 0; k < n; k++) {
        const id = v < 2 ? u16(b, i) : u32(b, i);
        i += v < 2 ? 2 : 4;
        let how = 0;
        if (v) { how = b[i + 1] & 15; i += 2; }
        i += 2;
        const base = uN(b, i, baseSize); i += baseSize;
        const parts = [];
        const count = u16(b, i); i += 2;
        for (let e = 0; e < count; e++) { i += idxSize; const off = uN(b, i, offSize); i += offSize; const len = uN(b, i, lenSize); i += lenSize; parts.push([base + off, len, how]); }
        places.set(id, parts);
      }
    } else if (x.type === 'iref') {
      for (const r of boxes(b, p, x.end)) {
        const wide = v ? 4 : 2, id = uN(b, r.start, wide), n = u16(b, r.start + wide);
        if (r.type === 'dimg') refs.set(id, Array.from({ length: n }, (_, k) => uN(b, r.start + wide + 2 + k * wide, wide)));
      }
    } else if (x.type === 'iprp') {
      for (const s of boxes(b, x.start, x.end)) {
        if (s.type === 'ipco') for (const q of boxes(b, s.start, s.end)) props.push(q);
        else if (s.type === 'ipma') {
          const sv = b[s.start], wide = b[s.start + 3] & 1;
          let i = s.start + 4;
          const n = u32(b, i); i += 4;
          for (let k = 0; k < n; k++) {
            const id = sv ? u32(b, i) : u16(b, i); i += sv ? 4 : 2;
            const c = b[i++], list = [];
            for (let e = 0; e < c; e++) { if (wide) { list.push(u16(b, i) & 0x7fff); i += 2; } else list.push(b[i++] & 0x7f); }
            links.set(id, list);
          }
        }
      }
    }
  }
  const prop = (id, type) => (links.get(id) || []).map((k) => props[k - 1]).filter((q) => q?.type === type);
  const data = (id) => {
    const parts = (places.get(id) || []).map(([off, len, how]) => { const at = how === 1 ? idat + off : off; return b.subarray(at, at + len); });
    if (parts.length === 1) return parts[0];
    const out = new Uint8Array(parts.reduce((n, q) => n + q.length, 0));
    let at = 0;
    for (const q of parts) { out.set(q, at); at += q.length; }
    return out;
  };
  const size = (id) => { const q = prop(id, 'ispe')[0]; return q ? [u32(b, q.start + 4), u32(b, q.start + 8)] : [0, 0]; };
  const type = types.get(primary);
  let tiles = [primary], cols = 1, rows = 1, [width, height] = size(primary);
  if (type === 'grid') {
    const g = data(primary);
    rows = g[2] + 1; cols = g[3] + 1;
    [width, height] = g[1] & 1 ? [u32(g, 4), u32(g, 8)] : [u16(g, 4), u16(g, 6)];
    tiles = refs.get(primary) || [];
  }
  if (!tiles.length || types.get(tiles[0]) !== 'hvc1') throw new Fail('HEIC_KIND');
  const cfg = prop(tiles[0], 'hvcC')[0];
  if (!cfg) throw new Fail('DAMAGED');
  const hvcC = b.slice(cfg.start, cfg.end);
  const [tileWidth, tileHeight] = size(tiles[0]);
  const rot = prop(primary, 'irot')[0], mir = prop(primary, 'imir')[0], colr = prop(primary, 'colr')[0] || prop(tiles[0], 'colr')[0];
  const p3 = !!colr && (/Display P3/.test(String.fromCharCode(...b.subarray(colr.start, Math.min(colr.end, colr.start + 700))).replace(/\0/g, '')) || (tag(b, colr.start) === 'nclx' && u16(b, colr.start + 4) === 12));
  return { width, height, cols, rows, tileWidth, tileHeight, turn: rot ? b[rot.start] & 3 : 0, mirror: mir ? b[mir.start] & 1 : null, hvcC, codec: codecOf(hvcC), p3, tiles: tiles.map(data) };
}

function codecOf(c) {
  const space = ['', 'A', 'B', 'C'][c[1] >> 6], tier = c[1] & 32 ? 'H' : 'L', profile = c[1] & 31;
  let flags = u32(c, 2), rev = 0;
  for (let i = 0; i < 32; i++) { rev = ((rev << 1) | (flags & 1)) >>> 0; flags >>>= 1; }
  const more = [...c.subarray(6, 12)];
  while (more.length && !more.at(-1)) more.pop();
  return `hvc1.${space}${profile}.${rev.toString(16).toUpperCase()}.${tier}${c[12]}${more.map((x) => `.${x.toString(16).toUpperCase()}`).join('')}`;
}

/** Decodes to a canvas. */
export async function decodeHeic(bytes, makeCanvas) {
  const h = parseHeic(bytes);
  const config = { codec: h.codec, description: h.hvcC, codedWidth: h.tileWidth, codedHeight: h.tileHeight, optimizeForLatency: true, colorSpace: { primaries: h.p3 ? 'smpte432' : 'bt709', transfer: 'iec61966-2-1', matrix: h.p3 ? 'smpte170m' : undefined, fullRange: true } };
  // Photos say "still picture"; the video decoder of the device may only list
  // the main profile, which reads the same data.
  let ok = false;
  for (const codec of [h.codec, `hvc1.${h.hvcC[17] & 7 ? '2.4' : '1.6'}.L${h.hvcC[12]}.B0`]) {
    config.codec = codec;
    ok = !!globalThis.VideoDecoder && !!(await VideoDecoder.isConfigSupported(config).catch(() => null))?.supported;
    if (ok) break;
  }
  if (!ok) throw new Fail('HEIC_DEVICE');
  const swap = h.turn % 2 === 1;
  const flat = makeCanvas(h.width, h.height), ctx = flat.getContext('2d');
  await new Promise((resolve, reject) => {
    const dec = new VideoDecoder({
      output(frame) { const k = Math.round(frame.timestamp / 1000); ctx.drawImage(frame, (k % h.cols) * h.tileWidth, Math.floor(k / h.cols) * h.tileHeight); frame.close(); },
      error: () => reject(new Fail('HEIC_DEVICE')),
    });
    dec.configure(config);
    h.tiles.forEach((data, i) => dec.decode(new EncodedVideoChunk({ type: 'key', timestamp: i * 1000, data })));
    dec.flush().then(() => { dec.close(); resolve(); }, () => reject(new Fail('HEIC_DEVICE')));
  });
  if (!h.turn && h.mirror == null) return flat;
  const out = makeCanvas(swap ? h.height : h.width, swap ? h.width : h.height), o = out.getContext('2d');
  o.translate(out.width / 2, out.height / 2);
  if (h.mirror != null) o.scale(h.mirror ? -1 : 1, h.mirror ? 1 : -1);
  o.rotate(-h.turn * Math.PI / 2);
  o.drawImage(flat, -h.width / 2, -h.height / 2);
  return out;
}
