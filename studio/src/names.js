/* 起名字：挑稿子里没用过的。点用大写字母，线和圆用小写；O、P、Q 容易认错，都不用。 */
export const KEYWORDS = new Set(['line', 'circle', 'meet', 'divide', 'dist', 'stroke', 'segment', 'arc', 'assert', 'perp', 'parallel', 'tangent', 'on', 'def', 'return', 'mirror', 'rotate']);

export function namer(text) { // → point()、curve()，叫一次给一个新的
  const used = new Set(text.replace(/\/\/.*/g, '').match(/[A-Za-z]\w*/g) || []);
  const unused = (letters) => {
    for (let n = 0; ; n++) for (const c of letters) {
      const x = n ? c + n : c;
      if (!used.has(x) && !KEYWORDS.has(x)) { used.add(x); return x; }
    }
  };
  return { point: () => unused('ABCDEFGHIJKLMNRSTUVWXYZ'), curve: () => unused('abcdefghijklmnrstuvwxyz') };
}
