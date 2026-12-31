// How a page's drawing leaves things: how many saved states («q») nobody closed, and how many closings («Q») are one too many.
// It reads the drawing's words; what goes inside texts, pictures and comments doesn't count.
export function openStates(s) {
  let depth = 0, extra = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(') { for (let deep = 1; deep && ++i < s.length;) { if (s[i] === '\\') i++; else if (s[i] === '(') deep++; else if (s[i] === ')') deep--; } }
    else if (c === '%') { while (i + 1 < s.length && s[i + 1] !== '\n' && s[i + 1] !== '\r') i++; }
    else if (c === '<' && s[i + 1] !== '<') { const end = s.indexOf('>', i); if (end < 0) break; i = end; }
    else if (c === '/' || /[\w'".*+-]/.test(c)) {
      let e = i + 1;
      while (e < s.length && !/[\s()<>[\]{}/%]/.test(s[e])) e++;
      const word = s.slice(i, e);
      i = e - 1;
      if (word === 'q') depth++;
      else if (word === 'Q') { if (depth) depth--; else extra++; }
      // A picture written right there: its bytes go until EI on its own.
      else if (word === 'ID') { const end = /\sEI(?=[\s]|$)/g; end.lastIndex = e; const m = end.exec(s); if (!m) break; i = m.index + 2; }
    }
  }
  return { left: depth, extra };
}
