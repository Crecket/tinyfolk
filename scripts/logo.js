// The name in blocks, like the characters. Each row is one line of the letter.
const LETTERS = { t: ['.#.', '###', '.#.', '.#.', '.#.', '.##', '...'], i: ['#', '.', '#', '#', '#', '#', '.'], n: ['....', '....', '###.', '#..#', '#..#', '#..#', '....'], y: ['....', '....', '#..#', '#..#', '.###', '...#', '###.'], f: ['.##', '#..', '###', '#..', '#..', '#..', '...'], o: ['....', '....', '.##.', '#..#', '#..#', '.##.', '....'], l: ['#', '#', '#', '#', '#', '#', '.'], k: ['#...', '#...', '#..#', '#.#.', '##..', '#.##', '....'] };
export function logo(word) {
  let x = 0, d = '';
  for (const letter of word) {
    LETTERS[letter].forEach((row, y) => [...row].forEach((on, i) => { if (on === '#') d += `M${x + i} ${y}h1v1h-1z`; }));
    x += LETTERS[letter][0].length + 1;
  }
  return `<svg viewBox="0 0 ${x - 1} 7" aria-hidden="true" shape-rendering="crispEdges"><path d="${d}"/></svg>`;
}
