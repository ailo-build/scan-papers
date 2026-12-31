// Half-finished papers, in this browser (IndexedDB). Nothing is uploaded. The list of pages goes on its own, so saving a step is light.
let db;
const open = () => (db ??= new Promise((ok, no) => {
  const r = indexedDB.open('papeles', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('works', { keyPath: 'id' }); r.result.createObjectStore('files', { keyPath: 'id' }).createIndex('work', 'work'); };
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); db = null; }; ok(r.result); };
  r.onerror = () => { db = null; no(r.error); };
}));
async function run(name, mode, fn) {
  const d = await open();
  return new Promise((ok, no) => { const t = d.transaction(name, mode), r = fn(t.objectStore(name)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); });
}
export const KEEP = 3, DAYS = 30;
export const works = {
  /** The latest ones. Old ones, and those already saved as a PDF, go away by themselves. */
  async list(now = Date.now()) {
    const all = (await run('works', 'readonly', (o) => o.getAll())).sort((a, b) => b.updatedAt - a.updatedAt), stay = all.filter((w) => !w.saved && now - w.updatedAt < DAYS * 864e5).slice(0, KEEP);
    for (const w of all) if (!stay.includes(w)) await works.remove(w.id);
    return stay;
  },
  put: (work) => run('works', 'readwrite', (o) => o.put(work)),
  /** file: { id, work, kind, blob, small, w, h, name } */
  file: (file) => run('files', 'readwrite', (o) => o.put(file)),
  files: (work) => run('files', 'readonly', (o) => o.index('work').getAll(work)),
  async remove(id) {
    await run('works', 'readwrite', (o) => o.delete(id));
    const keys = await run('files', 'readonly', (o) => o.index('work').getAllKeys(id));
    if (keys.length) await run('files', 'readwrite', (o) => { keys.forEach((k) => o.delete(k)); });
  },
};
