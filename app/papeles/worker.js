// The slow part of a page, away from the screen: finding the paper, flattening it and cleaning it.
import { readPhoto } from '../taller/core/find.js';
import { scan, bitsOf } from '../taller/core/clean.js';
import { zlibSync } from '../taller/vendor/fflate.js';

export function work({ op, data, width, height, ...o }) {
  if (op === 'find') return { out: readPhoto(data, width, height), move: [] };
  const r = scan({ data, width, height }, o), bits = o.bits ? zlibSync(bitsOf(r.data, r.width, r.height), { level: 9 }) : null;
  return { out: { ...r, bits }, move: [r.data.buffer, ...(bits ? [bits.buffer] : [])] };
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  postMessage({ ready: true });
  self.onmessage = ({ data: { id, job } }) => { try { const { out, move } = work(job); postMessage({ id, out }, move); } catch (err) { postMessage({ id, error: String(err?.message || err) }); } };
}
