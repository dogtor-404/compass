/* 能选的动作。点了一个动作，就一个一个地问，在图上点着回答；图上点不出来的，下面才给几个按钮。问完了，往稿子里写一句。
 *
 * h 是现在的情况，见 hand.js：s 看过一遍的验算结果（见 aim.js 的 survey），said 已经答了什么，
 * width 圆规上次量的两个点，last 刚描了一段的圆，units 稿子里描好的每一句，chosen 其中要搬的那几句。
 *
 *   blocked(s)  还不能用的话，说为什么
 *   ask(h)      下一个问题，问完了返回空的：{ text, tap, keys, side, go, why }
 *               tap   图上能点什么：point 点和交叉的地方，cross 还没起名字的交叉，line 直线，piece 一段，unit 描好的一笔
 *               look  只能点这几个，凑近了让用户点
 *               keys  下面给几个按钮：{ it 按了就答什么（一组就是一下答几个）, label }；side 是话旁边的小按钮
 *               go    能点好几样，按这个按钮才算完；一开始替用户选好 choose(h)，spread(h, u) 是一笔连同它搬过去的样子
 *               why(it) 这个不能选的话，说为什么
 *   refuse(h)   答完了但不用写，说为什么
 *   preview(h)  画出来会是什么样：{ shape: circle、arc、segment、line、dot … }
 *   write(t, h) 写进稿子，t 是 draft.js 的 pen */
import { gap, near, on, same, lineOf, pieces, pieceMark, covers, flipBy, turnBy, turns, drawn } from './aim.js';

const icon = (inside) => `<svg viewBox="0 0 24 24" aria-hidden="true">${inside}</svg>`;
const dot = (x, y, r = 2.1) => `<circle class="d" cx="${x}" cy="${y}" r="${r}"/>`;

const segment = (a, b) => ({ shape: 'segment', a, b });
const between = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const across = (A, B) => { const m = between(A, B, 0.5); return { type: 'line', x: m.x, y: m.y, dx: A.y - B.y, dy: B.x - A.x }; }; // AB 的中垂线
const upright = (l, X) => ({ type: 'line', x: X.x, y: X.y, dx: -l.dy, dy: l.dx }); // 过 X 垂直于 l
const already = (s, c) => { const old = s.curves.find((o) => same(o, c)); return old && `这${c.type === 'line' ? '条直线' : '个圆'}已经画过了`; };
const there = (s, p) => s.points.find((q) => near(p, q));

const say = (p) => (p.name ? ` ${p.name} ` : '这个点'); // 交叉的地方，画完这一笔才有名字
const not = (A) => (p) => (p === A ? '刚点过它，换一个' : '');
const ends = (first, second) => ({ said: [A, B] }) => { // 两头各点一个点
  if (!A) return { text: first, tap: 'point' };
  return B ? null : { text: second(say(A)).trim(), tap: 'point', why: not(A) };
};

// 直线上找两个点来代表它：作它用的那两个最好，其次是它上面有名字的点，再不行就取交点
function twoOn(s, l) {
  const mine = s.points.filter((p) => on(p, l)), made = mine.filter((p) => l.from.includes(p.id));
  return [...new Set([...made, ...mine, ...s.crosses.filter((p) => on(p, l))])].slice(0, 2);
}
const parts = (A, B, n) => Array.from({ length: n - 1 }, (_, i) => between(A, B, (i + 1) / n));

/* 对称、旋转：chosen 里那几句搬过去的样子。已经描好的不算 */
const inked = (h) => h.units.flatMap((u) => u.marks);
const copies = (moves, marks, all) => marks.flatMap((m) => moves.map((f) => f(m))).filter((m) => !drawn(m, all));
function moving({ said: [x, n] }) { // 每一份怎么搬
  if (x?.type === 'line') return [flipBy(x)];
  return n ? Array.from({ length: n - 1 }, (_, i) => turnBy(x, ((i + 1) * 2 * Math.PI) / n)) : [];
}
const pickUnits = (h) => { const all = inked(h), moves = moving(h); return h.units.filter((u) => copies(moves, u.marks, all).length); };
const inOrder = (units) => [...units].sort((a, b) => a.from - b.from);
const copied = (h) => copies(moving(h), [...(h.chosen ?? pickUnits(h))].flatMap((u) => u.marks), inked(h));
const spread = (h, u) => [...u.marks, ...copies(moving(h), u.marks, inked(h))];
const carry = (h, go) => ({ text: '红的会画出来，不想要的点掉', tap: 'unit', go, why: (u) => (pickUnits(h).includes(u) ? '' : '这一笔搬过去还在原处，不用搬') });

/* 描边。said 里一样是一条线上的几段 { c, chosen, all }：chosen 是段号，all 是整个圆都要。顺着滑过好几条线，就有好几样。
 * 滑的两头分不清停在哪个交点的，said 是 { loose, cut } 和接着点的交点，见 trace.js 的 unsure。
 * 都是描好的，就擦掉；有还没描的，就只描不擦。和前后描好的连成一片时合成一笔 */
const inkOver = (h) => { const [x, ...ends] = h.said; return (x?.cut ? x.cut(ends) : h.said).map((o) => over(h, o)); };
function over({ s, units }, { c, chosen, all }) { // 这条线上原来描了哪些：mine 是能改的几笔，kept 是块里的
  const list = pieces(s, c), rows = s.r.strokes.map((k, i) => ({ line: k.line, on: covers(s, i, list) })).filter((x) => x.on.length);
  const single = (x) => units.some((u) => u.kind === 'stroke' && u.from === x.line), mine = rows.filter(single);
  const done = new Set(mine.flatMap((x) => x.on)), kept = new Set(rows.filter((x) => !single(x)).flatMap((x) => x.on));
  const erase = !all && [...chosen].every((i) => done.has(i));
  return { c, chosen, all, list, mine, done, erase, stuck: !all && !erase && [...chosen].every((i) => done.has(i) || kept.has(i)) };
}
function runs(want, n, round) { // 连成一片的段号。圆是首尾相接的
  const has = (i) => (round ? want.has((i + n) % n) : want.has(i));
  if (want.size === n) return [[...Array(n).keys()]];
  return [...want].filter((i) => !has(i - 1)).map((i) => { const run = []; for (let j = i; has(j); j++) run.push(j % n); return run; });
}
function writeInk(t, h) {
  const all = inkOver(h), erase = all.every((o) => o.erase);
  t.ink(all.filter((o) => !o.stuck && o.erase === erase).flatMap((o) => redo(t, o)));
}
function redo(t, { c, chosen, all, list, mine, done, erase }) { // 去掉这条线上要改的几笔，返回改成哪几段
  const round = c.type === 'circle', want = new Set(all ? list.keys() : done), rest = [];
  if (!all) chosen.forEach((i) => (erase ? want.delete(i) : want.add(i)));
  const cut = erase ? mine.filter((x) => x.on.some((i) => chosen.has(i))) : [];
  const left = erase ? new Set(cut.flatMap((x) => x.on).filter((i) => want.has(i))) : want;
  for (const run of runs(left, list.length, round)) if (erase || all || run.some((i) => chosen.has(i))) rest.push(run);
  for (const x of new Set([...cut, ...mine.filter((x) => rest.some((run) => run.includes(x.on[0])))])) t.drop({ from: x.line, to: x.line });
  return rest.map((run) => (round && run.length === list.length ? { on: c } : { on: c, a: list[run[0]].a, b: list[run.at(-1)].b }));
}

export const ACTS = {
  circle: {
    name: '圆', icon: icon(`<circle cx="12" cy="12" r="8.500"/><path d="M12 12L17.800 5.900"/>${dot(12, 12)}`),
    ask({ said: [O, A, B], width }) {
      if (!O) return { text: '圆心是哪个点？', tap: 'point' };
      if (!A) return { text: '半径是哪两个点之间的距离？先点一个', tap: 'point', keys: width.length ? [{ it: width, label: `和上次一样 ${width.map((p) => p.name).join('')}` }] : [] };
      return B ? null : { text: `从${say(A)}量到哪个点？`, tap: 'point', why: not(A) };
    },
    refuse: ({ s, said: [O, A, B] }) => already(s, { type: 'circle', x: O.x, y: O.y, r: gap(A, B) }),
    preview: ({ said: [O, A, B] }) => (B ? [segment(A, B), { shape: 'circle', x: O.x, y: O.y, r: gap(A, B) }] : []),
    write(t, { said }) {
      const [O, A, B] = said.map((p) => t.point(p));
      t.add(`${t.curve()} = circle(${O}, ${O === A ? B : O === B ? A : `dist(${A}, ${B})`})`);
    },
  },
  line: {
    name: '直线', icon: icon(`<path d="M3.500 19.500L20.500 4.500"/>${dot(8, 15.5)}${dot(16, 8.5)}`),
    ask: ends('直线过哪两个点？先点一个', (A) => `过${A}和哪个点？`),
    refuse: ({ s, said: [A, B] }) => already(s, lineOf(A, B)),
    preview: ({ said: [A, B] }) => (B ? [{ shape: 'line', ...lineOf(A, B) }] : []),
    write(t, { said }) { const [A, B] = said.map((p) => t.point(p)); t.add(`${t.curve()} = line(${A}, ${B})`); },
  },
  cross: {
    name: '交点', icon: icon(`<path d="M4 6.500L20 17.500M4 17.500L20 6.500"/>${dot(12, 12, 2.8)}`),
    blocked: (s) => (s.crosses.length ? '' : s.curves.length < 2 ? '还没有交叉的地方，先画圆或直线' : '交叉的地方都起过名字了'),
    ask: ({ said: [X] }) => (X ? null : { text: '给哪个交叉的地方起名字？', tap: 'cross' }),
    preview: ({ said: [X] }) => (X ? [{ shape: 'dot', x: X.x, y: X.y }] : []),
    write(t, { said: [X] }) { t.point(X); },
  },
  ink: {
    name: '描边', icon: icon('<circle cx="12" cy="12" r="8.500" opacity=".4"/><path d="M12 3.500A8.500 8.500 0 0 1 20.500 12" stroke-width="3.800"/>'),
    blocked: (s) => (s.curves.length ? '' : '先画出直线或圆，才有得描'),
    ask({ said: [run, ...ends], last }) {
      if (!run) return { text: last ? '还要留下哪一段？' : '要留下哪一段？点两个交点之间，或者顺着滑', tap: 'piece', side: last && { it: { c: last, all: true }, label: '整个圆' } }; // 旁边有按钮就少说一句，免得挤成三行
      const q = run.loose?.[ends.length];
      return q ? { text: q.first ? '从哪个交点开始描？' : '描到哪个交点为止？', tap: 'point', look: q.at } : null;
    },
    refuse(h) {
      const all = inkOver(h);
      if (!all.length) return '两头是同一个点，换一个';
      return all.every((o) => o.stuck || o.erase) && all.some((o) => o.stuck) && '这一段是搬过来的，要改先撤销那一步';
    },
    preview: (h) => (h.said[0]?.cut ? inkOver(h).flatMap(({ chosen, list }) => [...chosen].map((i) => pieceMark(list[i]))) : []),
    erases: (h) => inkOver(h).every((o) => o.erase), write: writeInk,
  },
  perp: {
    name: '垂线', icon: icon('<path d="M3.500 19.500H20.500M12 19.500V4M12 14.500H17V19.500"/>'),
    blocked: (s) => (s.curves.some((c) => c.type === 'line') ? '' : '先用“直线”画一条，才有垂线'),
    ask({ s, said: [l, X] }) {
      if (!l) return { text: '垂直于哪条直线？', tap: 'line', why: (c) => (twoOn(s, c).length > 1 ? '' : '这条直线上还找不到两个点，先画一条和它相交的') };
      return X ? null : { text: '过哪个点画垂线？', tap: 'point' };
    },
    refuse: ({ s, said: [l, X] }) => already(s, upright(l, X)),
    preview: ({ said: [l, X] }) => (X ? [{ shape: 'line', ...upright(l, X) }] : []),
    write(t, { s, said: [l, X] }) {
      const [A, B, x] = [...twoOn(s, l), X].map((p) => t.point(p));
      t.add(`${t.curve()} = ${on(X, l) ? 'perp_at' : 'perp_from'}(${A}, ${B}, ${x})`);
    },
  },
  mid: {
    name: '中点', icon: icon(`<path d="M3.500 12H20.500M3.500 8.500V15.500M20.500 8.500V15.500"/>${dot(12, 12, 2.8)}`),
    ask: ends('哪两个点的正中间？先点一个', (A) => `${A}和哪个点的正中间？`),
    refuse: ({ s, said: [A, B] }) => { const M = there(s, between(A, B, 0.5)); return M && `正中间已经有点了，就是 ${M.name}`; },
    preview: ({ said: [A, B] }) => (B ? [segment(A, B), { shape: 'dot', ...between(A, B, 0.5) }] : []),
    write(t, { said }) { const [A, B] = said.map((p) => t.point(p)); t.add(`${t.pointName()} = midpoint(${A}, ${B})`); },
  },
  bisect: {
    name: '中垂线', icon: icon('<path d="M3.500 13H20.500M3.500 10V16M20.500 10V16M12 3V21"/>'),
    ask: ends('垂直平分哪两个点之间？先点一个', (A) => `${A}和哪个点之间？`),
    refuse: ({ s, said: [A, B] }) => already(s, across(A, B)),
    preview: ({ said: [A, B] }) => (B ? [segment(A, B), { shape: 'line', ...across(A, B) }] : []),
    write(t, { said }) { const [A, B] = said.map((p) => t.point(p)); t.add(`${t.curve()} = bisector(${A}, ${B})`); },
  },
  divide: {
    name: '等分', icon: icon('<path d="M3.500 12H20.500M3.500 7.500V16.500M20.500 7.500V16.500M9.200 9.500V14.500M14.800 9.500V14.500"/>'),
    ask({ said }) {
      const q = ends('等分哪两个点之间？先点一个', (A) => `从${A}到哪个点？`)({ said }), [A, B, n] = said;
      return q || n ? q : { text: `${say(A)}到${say(B)}分成几份？`.trim(), keys: Array.from({ length: 14 }, (_, i) => ({ it: i + 2, label: String(i + 2) })) };
    },
    refuse: ({ s, said: [A, B, n] }) => parts(A, B, n).every((p) => there(s, p)) && '这几个分点都已经有了',
    preview: ({ said: [A, B, n] }) => (B ? [segment(A, B), ...(n ? parts(A, B, n).map((p) => ({ shape: 'dot', ...p })) : [])] : []),
    write(t, { s, said: [A, B, n] }) {
      const [a, b] = [A, B].map((p) => t.point(p));
      t.add(`${parts(A, B, n).map((p) => (there(s, p) ? '_' : t.pointName())).join(', ')} = divide(${a}, ${b}, ${n})`);
    },
  },
  mirror: {
    name: '对称', icon: icon('<path d="M12 3V21" stroke-dasharray="2.400 3"/><path d="M8.500 6.500V17.500H3.500Z"/><path d="M15.500 6.500V17.500H20.500Z" opacity=".45"/>'),
    blocked: (s) => (!s.r.strokes.length ? '先用“描边”描出一半，再对称过去' : s.curves.some((c) => c.type === 'line') ? '' : '先画一条直线当对称轴'),
    ask: (h) => (h.said.length ? carry(h, '对称过去') : { text: '沿哪条直线对称？', tap: 'line', why: (l) => (pickUnits({ ...h, said: [l] }).length ? '' : '描好的沿它本来就是对称的') }),
    choose: pickUnits, spread, preview: copied,
    write(t, { said: [l], chosen }) { t.wrap(`mirror(${l.name})`, inOrder(chosen)); },
  },
  rotate: {
    name: '旋转', icon: icon(`<path d="M19.500 13A7.600 7.600 0 1 1 17 6.200"/><path d="M17.500 2.500V6.700H13.300"/>${dot(12, 12)}`),
    blocked: (s) => (s.r.strokes.length ? '' : '先用“描边”描出一份，再转一圈'),
    ask(h) {
      const { s, said: [O, n] } = h;
      if (!O) return { text: '绕哪个点转一圈？', tap: 'point', why: (p) => (turns(s, p).length ? '' : '还转不了，先在它周围的圆上分出几份') };
      if (!n) return { text: `绕${say(O)}一圈转几份？`, keys: turns(s, O).map((w) => ({ it: w.n, label: String(w.n) })), why: (k) => (pickUnits({ ...h, said: [O, k] }).length ? '' : `转 ${k} 份，描好的还是老样子`) };
      return carry(h, '转一圈');
    },
    choose: pickUnits, spread, preview: copied,
    write(t, { s, said: [O, n], chosen }) {
      const { A, B } = turns(s, O).find((w) => w.n === n), [o, a, b] = [O, A, B].map((p) => t.point(p));
      t.wrap(`rotate(${o}, ${a}, ${b})`, inOrder(chosen));
    },
  },
};
export const ICONS = {
  undo: icon('<path d="M8.500 4.500L4 9L8.500 13.500"/><path d="M4 9H14.500A5.300 5.300 0 0 1 14.500 19.600H8.500"/>'),
  play: icon('<path class="d" d="M7.500 4.500V19.500L19.500 12Z"/>'),
};
