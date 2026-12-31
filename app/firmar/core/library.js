// What the person keeps: signatures, initials, details and signed copies. Here is
// the file that moves it from one device to another, which can be locked with a
// password (AES-GCM, key from PBKDF2, both from the browser's own crypto).
import { Fail } from './fail.js';

export const FORMAT = 'pdf-signer-library';
export const VERSION = 1;
export const KINDS = ['signature', 'initials', 'detail'];

const LIMITS = {
  items: 500,
  documents: 200,
  imageBytes: 5 * 1024 * 1024,
  documentBytes: 60 * 1024 * 1024,
  text: 500,
  label: 80,
};
export const PBKDF2_ITERATIONS = 600_000;

const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Fail('NO_CRYPTO');
  return s;
};

export function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function toBase64(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function fromBase64(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(str)) throw new Fail('INVALID_FILE');
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const isImageType = (t) => t === 'image/png' || t === 'image/jpeg';

/** Checks one mark that came from outside. null when it's no good. */
export function cleanItem(raw) {
  if (!raw || typeof raw !== 'object' || !KINDS.includes(raw.kind)) return null;
  const item = {
    id: str(raw.id, 100) || newId(),
    kind: raw.kind,
    label: str(raw.label, LIMITS.label),
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
  };
  if (raw.kind === 'detail') {
    item.text = str(raw.text, LIMITS.text);
    if (!item.text) return null;
    return item;
  }
  const img = raw.image;
  if (!img || !isImageType(img.type) || !(img.data instanceof Uint8Array)) return null;
  if (img.data.length === 0 || img.data.length > LIMITS.imageBytes) return null;
  item.image = { type: img.type, data: img.data, width: Number(img.width) || 0, height: Number(img.height) || 0 };
  return item;
}

export function cleanDocument(raw) {
  if (!raw || typeof raw !== 'object' || !(raw.bytes instanceof Uint8Array)) return null;
  if (raw.bytes.length === 0 || raw.bytes.length > LIMITS.documentBytes) return null;
  const type = raw.type === 'application/pdf' || !raw.type ? 'application/pdf' : str(raw.type, 60);
  return {
    id: str(raw.id, 100) || newId(),
    name: str(raw.name, 200) || 'document.pdf',
    type,
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    bytes: raw.bytes,
  };
}

function pack({ items = [], documents = [] }) {
  return {
    format: FORMAT,
    version: VERSION,
    exportedAt: new Date().toISOString(),
    items: items.map(cleanItem).filter(Boolean).slice(0, LIMITS.items).map((it) => (
      it.image ? { ...it, image: { ...it.image, data: toBase64(it.image.data) } } : it
    )),
    documents: documents.map(cleanDocument).filter(Boolean).slice(0, LIMITS.documents).map((d) => ({ ...d, bytes: toBase64(d.bytes) })),
  };
}

function unpack(obj) {
  if (!obj || obj.format !== FORMAT || obj.version !== VERSION || !Array.isArray(obj.items)) {
    throw new Fail('INVALID_FILE');
  }
  const items = obj.items.slice(0, LIMITS.items).map((it) => {
    if (it && it.image && typeof it.image.data === 'string') {
      return cleanItem({ ...it, image: { ...it.image, data: fromBase64(it.image.data) } });
    }
    return cleanItem(it);
  }).filter(Boolean);
  const documents = (Array.isArray(obj.documents) ? obj.documents : []).slice(0, LIMITS.documents)
    .map((d) => (d && typeof d.bytes === 'string' ? cleanDocument({ ...d, bytes: fromBase64(d.bytes) }) : null))
    .filter(Boolean);
  return { items, documents };
}

async function deriveKey(password, salt, iterations) {
  const base = await subtle().importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** The library as a file. With a password, nobody else can read it. */
export async function exportLibrary(library, { password, iterations = PBKDF2_ITERATIONS } = {}) {
  const json = JSON.stringify(pack(library));
  if (!password) return new TextEncoder().encode(json);
  if (String(password).length < 8) throw new Fail('WEAK_PASSWORD');
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, iterations);
  const cipher = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(json)));
  return new TextEncoder().encode(JSON.stringify({
    format: FORMAT,
    version: VERSION,
    encrypted: true,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: toBase64(salt) },
    cipher: { name: 'AES-GCM', iv: toBase64(iv) },
    data: toBase64(cipher),
  }));
}

/** Does this file ask for a password? */
export function needsPassword(fileBytes) {
  try {
    const obj = JSON.parse(new TextDecoder().decode(fileBytes));
    return obj?.format === FORMAT && obj.encrypted === true;
  } catch { return false; }
}

/** Reads a library file. */
export async function importLibrary(fileBytes, { password } = {}) {
  let obj;
  try {
    obj = JSON.parse(new TextDecoder().decode(fileBytes));
  } catch {
    throw new Fail('INVALID_FILE');
  }
  if (obj?.format === FORMAT && obj.encrypted === true) {
    if (!password) throw new Fail('NEEDS_PASSWORD');
    const it = Number(obj.kdf?.iterations);
    if (obj.kdf?.name !== 'PBKDF2' || obj.cipher?.name !== 'AES-GCM' || !(it >= 100_000 && it <= 10_000_000)) {
      throw new Fail('INVALID_FILE');
    }
    const key = await deriveKey(password, fromBase64(obj.kdf.salt), it);
    let plain;
    try {
      plain = await subtle().decrypt({ name: 'AES-GCM', iv: fromBase64(obj.cipher.iv) }, key, fromBase64(obj.data));
    } catch {
      throw new Fail('BAD_PASSWORD');
    }
    obj = JSON.parse(new TextDecoder().decode(plain));
  }
  return unpack(obj);
}

/** Adds what comes in to what is here. The newest one of each wins. */
export function mergeLibraries(current, incoming) {
  const merge = (a, b, stamp) => {
    const map = new Map(a.map((x) => [x.id, x]));
    for (const x of b) {
      const old = map.get(x.id);
      if (!old || (stamp(x) ?? 0) >= (stamp(old) ?? 0)) map.set(x.id, x);
    }
    return [...map.values()];
  };
  return {
    items: merge(current.items || [], incoming.items || [], (x) => x.updatedAt),
    documents: merge(current.documents || [], incoming.documents || [], (x) => x.createdAt),
  };
}
