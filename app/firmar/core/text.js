// Dates and names, and what the PDF's built-in letters can write.
const EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
/** Helvetica, which every PDF reader has, covers Western languages. The rest is drawn as a picture. */
export const plainLetters = (s) => [...String(s).normalize('NFC')].every((ch) => { const c = ch.codePointAt(0); return (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || EXTRA.has(ch); });

const two = (n) => String(n).padStart(2, '0');
export const DATE_STYLES = ['dmy', 'mdy', 'ymd', 'long'];
export function formatDate(style = 'dmy', lang = 'en', date = new Date()) {
  const d = two(date.getDate()), m = two(date.getMonth() + 1), y = date.getFullYear();
  if (style === 'long') return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
  return { dmy: `${d}/${m}/${y}`, mdy: `${m}/${d}/${y}`, ymd: `${y}-${m}-${d}` }[style] || `${d}/${m}/${y}`;
}
/** A date the way a form asks for it: «dd/mm/yyyy», «mm-dd-yy»… '' when it doesn't say. */
export function asPattern(how, d = new Date()) {
  if (!/d/i.test(how || '') || !/m/i.test(how) || !/y/i.test(how) || /mmm|[^dmy\s/.\-]/i.test(how)) return '';
  return how.toLowerCase().replace(/d+|m+|y+/g, (k) => (k[0] === 'y' ? String(d.getFullYear()).slice(k.length > 2 ? 0 : -2) : String(k[0] === 'd' ? d.getDate() : d.getMonth() + 1).padStart(k.length, '0')));
}
export function safeFileName(name) {
  const s = String(name || '').replace(/[\u0000-\u001f<>:"/\\|?*\u202a-\u202e]/g, '-').replace(/^\.+/, '').trim().slice(0, 150);
  return s || 'document.pdf';
}
export const withSuffix = (name, suffix, ext = 'pdf') => safeFileName(`${String(name || 'document').replace(/\.[^.]{1,5}$/, '')}${suffix}.${ext}`);
