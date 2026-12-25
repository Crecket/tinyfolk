// Text for a terminal, where every line has a fixed number of places.
const WIDE = /\p{Emoji_Presentation}|[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/u, NONE = /\p{M}|[\u200b-\u200f]/u; // \p{M} has the variation selectors too
const wide = (ch) => (NONE.test(ch) ? 0 : WIDE.test(ch) ? 2 : 1);

// Names and files can hold anything: without control characters they cannot change the terminal.
export const plain = (text) => String(text ?? '').replace(/[\p{Cc}\p{Bidi_Control}\u2028\u2029]+/gu, ' ').trim();
export const widthOf = (text) => [...text].reduce((n, ch) => n + wide(ch), 0);

export function cut(text, width) {
  const clean = plain(text);
  if (widthOf(clean) <= width) return clean;
  let out = '', n = 0;
  for (const ch of clean) { if (n + wide(ch) > width - 1) break; out += ch; n += wide(ch); }
  return width > 0 ? `${out.trimEnd()}…` : '';
}
export function pad(text, width) { const t = cut(text, width); return t + ' '.repeat(Math.max(0, width - widthOf(t))); }

// Over at most `most` lines, broken between words. What does not fit is cut off.
export function wrap(text, width, most) {
  const words = plain(text).split(' '), lines = [];
  while (words.length && lines.length < most) {
    if (lines.length === most - 1) { lines.push(cut(words.join(' '), width)); break; }
    let line = words.shift();
    while (words.length && widthOf(`${line} ${words[0]}`) <= width) line += ` ${words.shift()}`;
    lines.push(cut(line, width));
  }
  return lines;
}
