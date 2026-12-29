/* 把答出来的每一笔写进稿子。只管文字：加一行、补一个名字、删一行、套进一个块；对不对由检查器说了算。 */
import { namer } from '../names.js';
import { meets, near } from './aim.js';

const plain = (line) => line.replace(/\/\/.*/, '').trim();
const inky = (line) => /^(stroke\b|mirror\b|rotate\b|\})/.test(line); // 描边那一类，和作图之间空一行

/* 稿子最外层的一句一句：{ from, to 第几行到第几行, kind }，kind 是 let、stroke、assert、mirror、rotate、def */
export function read(text) {
  const out = [];
  let deep = 0;
  text.split('\n').forEach((raw, i) => {
    const line = plain(raw);
    if (!line) return;
    if (line === '}') { deep--; out.at(-1).to = i + 1; return; }
    if (!deep) out.push({ from: i + 1, to: i + 1, kind: line.match(/^(stroke|assert|mirror|rotate|def)\b/)?.[1] ?? 'let' });
    if (line.endsWith('{')) deep++;
  });
  return out;
}
export const isInk = (u) => /^(stroke|mirror|rotate)$/.test(u.kind);

export function dropLast(text) { // 去掉最后一句；没有可去的返回 null
  const last = read(text).at(-1);
  if (!last) return null;
  const lines = text.split('\n');
  lines.splice(last.from - 1, last.to - last.from + 1);
  return lines.join('\n').trimEnd() + (lines.some(plain) ? '' : '\n');
}

/* 一支笔：在 text 上接着写，r 是它的验算结果。写完用 text() 取回来 */
export function pen(text, r) {
  const lines = text.trimEnd().split('\n'), name = namer(text), got = new Map(); // got：这一次刚取了名字的交点
  const curves = new Map(Object.entries(r.names).map(([n, id]) => [n, r.objects[id]]).filter(([, o]) => o.type !== 'point'));

  function add(line) {
    const last = lines.findLast((l) => l && plain(l));
    if (last && inky(plain(last)) !== inky(line)) lines.push('');
    lines.push(line);
  }
  function drop({ from, to }) { // 先空着，行号才不乱；text() 里再去掉
    for (let i = from - 1; i < to; i++) lines[i] = null;
    const next = lines.findIndex((l, i) => i >= to && l !== null), prev = lines.findLastIndex((l, i) => i < from - 1 && l !== null);
    if (prev >= 0 && lines[prev].trim() === '' && (next < 0 || lines[next].trim() === '')) lines[prev] = null; // 前后都是空行，只留一个
  }

  /* 点的名字。还没取的交点先取出来 */
  function point(p) {
    if (p.name) return p.name;
    if (!got.has(p)) {
      const n = name.point();
      got.set(p, n);
      if (!fill(p, n)) {
        const { a, b, k, n: count } = simplest(p.pairs);
        add(`${Array.from({ length: count }, (_, i) => (i === k ? n : '_')).join(', ')} = meet(${a.name}, ${b.name})`);
      }
    }
    return got.get(p);
  }
  function fill(p, n) { // 前面取过这两条线的另一个交点：把空着的那个名字补上，不另起一行
    for (const { from, kind } of read(lines.map((l) => l ?? '').join('\n'))) {
      const m = kind === 'let' && lines[from - 1].match(/^(\s*)(\w+)(\s*,\s*)(\w+)(\s*=\s*meet\(\s*)(\w+)(\s*,\s*)(\w+)(.*)$/);
      const x = m && curves.get(m[6]), y = m && curves.get(m[8]);
      if (!x || !y) continue;
      const k = meets(x, y).findIndex((q) => near(p, q)), slot = 2 + 2 * k;
      if (k < 0 || m[slot] !== '_') continue;
      m[slot] = n; lines[from - 1] = m.slice(1).join('');
      return true;
    }
    return false;
  }

  return {
    point, add, drop, curve: name.curve, pointName: name.point,
    ink(list) { // 描几段，见 aim.js 的 pieces。两头还没取的点先一起取好，照交点的次序起名字
      list.flatMap((q) => [q.a, q.b]).filter((p) => p && !p.name).sort((u, v) => u.pairs[0].k - v.pairs[0].k).forEach(point);
      for (const { on, a, b } of list) add(`stroke ${a ? `${on.type === 'line' ? 'segment' : 'arc'}(${on.name}, ${point(a)}, ${point(b)})` : on.name}`);
    },
    wrap(head, units) { // 把几句描边挪到最后，套进一个块
      const body = units.flatMap(({ from, to }) => lines.slice(from - 1, to)).map((l) => (l.trim() ? `  ${l}` : l));
      units.forEach(drop);
      add(`${head} {`);
      lines.push(...body, '}');
    },
    text: () => lines.filter((l) => l !== null).join('\n'),
  };
}
// 好几对线都经过同一点时挑哪一对：直线和直线最省，相切的放到最后，其余的用先画的
const simplest = (pairs) => pairs.reduce((a, b) => (cost(b) < cost(a) ? b : a));
const cost = ({ a, b, n }) => { const round = (a.type === 'circle') + (b.type === 'circle'); return round + (round && n === 1 ? 4 : 0); };
