// Small choices kept in this browser. What comes back is data from outside, so it is checked field by field.
export function checked(schema, raw, base) {
  const out = { ...base };
  for (const [k, ok] of Object.entries(schema)) if (raw && typeof raw === 'object' && k in raw && ok(raw[k])) out[k] = raw[k];
  return out;
}
export const oneOf = (...list) => (v) => list.includes(v);
export const isText = (max) => (v) => typeof v === 'string' && v.length <= max;
export const keep = {
  get(k, fallback) { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } },
};
