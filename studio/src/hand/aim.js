/* 图上有什么可点：从验算结果里找出有名字的点、还没起名字的交点、能描的一段段，和绕一个点能转几份。
 *
 * 只管算，不碰页面，坐标以 PQ 为 1。这里用的是小数，只拿来猜用户点的是哪一个；
 * 写进稿子以后照样逐步验算，猜错了检查器会拦下来。 */
export const TAU = 2 * Math.PI;
const SAME = 1e-7;                                 // 隔得比这还近，就当成同一个位置

export const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const near = (a, b) => gap(a, b) < SAME;
export function on(p, c) { // 点在不在线或圆上
  if (c.type === 'circle') return Math.abs(gap(p, c) - c.r) < 1e-9 * Math.max(1, c.r);
  return Math.abs((p.x - c.x) * c.dy - (p.y - c.y) * c.dx) < 1e-9 * Math.hypot(c.dx, c.dy) * Math.max(1, gap(p, c));
}
const parallel = (l, m) => Math.abs(l.dx * m.dy - l.dy * m.dx) < 1e-9 * Math.hypot(l.dx, l.dy) * Math.hypot(m.dx, m.dy);
export const same = (a, b) => a.type === b.type && (a.type === 'circle' ? near(a, b) && Math.abs(a.r - b.r) < SAME : parallel(a, b) && on(b, a));
export const lineOf = (A, B) => ({ type: 'line', x: A.x, y: A.y, dx: B.x - A.x, dy: B.y - A.y });

/* 两个图形的交点，次序和检查器给的一样。相切只有一个 */
export function meets(a, b) {
  const roots = (h, size) => (h < -1e-11 * size ? [] : h <= 1e-11 * size ? [0] : [Math.sqrt(h), -Math.sqrt(h)]);
  const go = (l, t) => ({ x: l.x + t * l.dx, y: l.y + t * l.dy });
  if (a.type === 'line' && b.type === 'line') {
    return parallel(a, b) ? [] : [go(a, ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / (a.dx * b.dy - a.dy * b.dx))];
  }
  if (a.type === 'circle' && b.type === 'circle') { // 站在 a 的圆心看 b 的圆心，左手边的在前
    if (near(a, b)) return [];
    const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy, s = (L + a.r ** 2 - b.r ** 2) / 2 / L, h = a.r ** 2 / L - s * s;
    return roots(h, Math.max(1, a.r ** 2 / L)).map((v) => ({ x: a.x + s * dx - v * dy, y: a.y + s * dy + v * dx }));
  }
  const [l, c] = a.type === 'line' ? [a, b] : [b, a]; // 沿直线的方向走，先碰到的在前
  const x = l.x - c.x, y = l.y - c.y, L = l.dx ** 2 + l.dy ** 2, m = (l.dx * x + l.dy * y) / L, h = m * m - (x * x + y * y - c.r ** 2) / L;
  return roots(h, Math.max(1, (x * x + y * y) / L, c.r ** 2 / L)).map((v) => go(l, -m - v));
}

/* 看一遍验算结果。points 有名字的点；curves 有名字的线和圆；crosses 交叉了、还没取名字的地方，
 * 每个记着经过它的是哪几对：{ a, b, k 是第几个交点, n 一共几个 } */
export function survey(r) {
  const own = new Set(Object.values(r.names)), mine = r.objects.filter((o) => own.has(o.id) && o.x !== undefined);
  const points = [], curves = [], crosses = [], at = grid();
  for (const o of mine) {
    if (o.type === 'point') { if (!at.find(o)) { points.push(o); at.put(o); } } else if (!curves.some((c) => same(c, o))) curves.push(o);
  }
  curves.forEach((c, i) => curves.slice(0, i).forEach((d) => {
    const [a, b] = c.type === 'line' && d.type === 'circle' ? [c, d] : [d, c], all = meets(a, b);
    all.forEach((p, k) => {
      let x = at.find(p);
      if (!x) { crosses.push(x = { ...p, pairs: [] }); at.put(x); }
      x.pairs?.push({ a, b, k, n: all.length });
    });
  }));
  return { r, points, curves, crosses, cut: new Map() };
}
function grid() { // 按位置找，不用挨个比
  const cells = new Map(), key = (i, j) => `${i},${j}`, of = (v) => Math.round(v * 1e5);
  return {
    put(p) { const k = key(of(p.x), of(p.y)); if (cells.has(k)) cells.get(k).push(p); else cells.set(k, [p]); },
    find(p) {
      const i = of(p.x), j = of(p.y);
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const q = cells.get(key(i + a, j + b))?.find((o) => near(o, p)); if (q) return q; }
      return undefined;
    },
  };
}
export const spotAt = (s, p) => s.points.find((q) => near(p, q)) ?? s.crosses.find((q) => near(p, q)); // 这个位置上的点或交点

/* ── 一段一段 ── */
export function along(c, p) { // 在圆上是角度 [0, 2π)，在直线上是沿它走了多远
  if (c.type === 'circle') return (Math.atan2(p.y - c.y, p.x - c.x) + TAU) % TAU;
  return ((p.x - c.x) * c.dx + (p.y - c.y) * c.dy) / Math.hypot(c.dx, c.dy);
}
/* 从哪里断开：直线上有名字的点；圆上要有别的线穿过、或者是描边的头，免得 P、Q 把整段弧切碎。
 * 凑不够两头时，还没取的交点也算上。返回 { on, a, b, from, to }：从 a 描到 b；整个圆没有 a、b */
export function pieces(s, c) {
  if (!s.cut.has(c)) s.cut.set(c, cutUp(s, c));
  return s.cut.get(c);
}
function cutUp({ r, points, curves, crosses }, c) {
  const ends = new Set(r.strokes.filter((k) => same(r.objects[k.on], c)).flatMap((k) => k.ends));
  const mine = points.filter((p) => on(p, c) && (c.type === 'line' || ends.has(p.id) || curves.some((o) => o !== c && on(p, o))));
  const cuts = mine.length > 1 ? mine : [...mine, ...crosses.filter((p) => p.pairs.some((q) => q.a === c || q.b === c))];
  const list = cuts.map((p) => ({ p, t: along(c, p) })).sort((u, v) => u.t - v.t);
  if (c.type === 'line') return list.slice(1).map((v, i) => ({ on: c, a: list[i].p, b: v.p, from: list[i].t, to: v.t }));
  if (list.length < 2) return [{ on: c, from: 0, to: TAU }];
  return list.map((u, i) => { const v = list[(i + 1) % list.length]; return { on: c, a: u.p, b: v.p, from: u.t, to: v.t > u.t ? v.t : v.t + TAU }; });
}
export function pieceAt(list, t) { // 位置 t 落在第几段。直线两头以外的算最靠边的那段
  const i = list.findIndex((q) => (t >= q.from && t <= q.to) || (q.on.type === 'circle' && t + TAU <= q.to));
  return i >= 0 ? i : t < list[0]?.from ? 0 : list.length - 1;
}

/* 离 p 最近的位置。m 是一个形状，见下面的 shapeOf；直线两头没有尽头 */
export function closest(m, p) {
  if (m.shape === 'line' || m.shape === 'segment') {
    const [A, dx, dy] = m.shape === 'line' ? [m, m.dx, m.dy] : [m.a, m.b.x - m.a.x, m.b.y - m.a.y], t = ((p.x - A.x) * dx + (p.y - A.y) * dy) / (dx * dx + dy * dy);
    const k = m.shape === 'line' ? t : Math.max(0, Math.min(1, t));
    return { x: A.x + k * dx, y: A.y + k * dy };
  }
  const at = (t) => ({ x: m.x + m.r * Math.cos(t), y: m.y + m.r * Math.sin(t) }), from = m.from ?? 0, sweep = m.sweep ?? TAU;
  const t = (Math.atan2(p.y - m.y, p.x - m.x) - from + 3 * TAU) % TAU;
  return t <= sweep ? at(from + t) : [at(from), at(from + sweep)].sort((a, b) => gap(a, p) - gap(b, p))[0];
}
export const markOf = (c) => (c.type === 'line' ? { shape: 'line', ...c } : { shape: 'circle', x: c.x, y: c.y, r: c.r });
export const pieceMark = ({ on: c, a, b, from, to }) => (c.type === 'line' ? { shape: 'segment', a, b } : { shape: 'arc', x: c.x, y: c.y, r: c.r, from, sweep: to - from });

/* 第 k 笔描边盖住了 list 里的哪几段 */
export function covers(s, k, list) {
  const st = s.r.strokes[k], c = list[0]?.on;
  if (!c || !same(s.r.objects[st.on], c)) return [];
  if (st.shape === 'circle') return list.map((_, i) => i);
  const [u, v] = st.ends.map((id) => along(c, s.r.objects[id]));
  return list.map((_, i) => i).filter((i) => {
    const mid = (list[i].from + list[i].to) / 2;
    return c.type === 'circle' ? (mid - u + 2 * TAU) % TAU < (v - u + 2 * TAU) % TAU : (mid - u) * (mid - v) < 0;
  });
}

/* ── 对称和旋转 ──
 * 描边换成不带名字的形状，才能搬到别处看样子：{ shape, x, y, r, from, sweep } 或 { shape, a, b } */
export function shapeOf(r, s) {
  const c = r.objects[s.on];
  if (s.shape === 'circle') return { shape: 'circle', x: c.x, y: c.y, r: c.r };
  const [a, b] = s.ends.map((id) => r.objects[id]);
  if (s.shape === 'segment') return { shape: 'segment', a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } };
  const from = along(c, a);
  return { shape: 'arc', x: c.x, y: c.y, r: c.r, from, sweep: (along(c, b) - from + TAU) % TAU };
}
export const flipBy = (l) => { // 沿直线 l 对称
  const n = l.dx ** 2 + l.dy ** 2, turn = 2 * Math.atan2(l.dy, l.dx);
  const move = (p) => { const t = (2 * ((p.x - l.x) * l.dx + (p.y - l.y) * l.dy)) / n; return { x: 2 * l.x + t * l.dx - p.x, y: 2 * l.y + t * l.dy - p.y }; };
  return (m) => (m.shape === 'segment' ? { ...m, a: move(m.a), b: move(m.b) } : { ...m, ...move(m), from: turn - (m.from ?? 0) - (m.sweep ?? 0) });
};
export const turnBy = (O, angle) => { // 绕 O 转
  const c = Math.cos(angle), s = Math.sin(angle), move = (p) => ({ x: O.x + (p.x - O.x) * c - (p.y - O.y) * s, y: O.y + (p.x - O.x) * s + (p.y - O.y) * c });
  return (m) => (m.shape === 'segment' ? { ...m, a: move(m.a), b: move(m.b) } : { ...m, ...move(m), from: (m.from ?? 0) + angle });
};
const sample = (m, n = 5) => Array.from({ length: n }, (_, i) => i / (n - 1)).map((t) => { // 沿着它均匀取几个点
  if (m.shape === 'segment') return { x: m.a.x + (m.b.x - m.a.x) * t, y: m.a.y + (m.b.y - m.a.y) * t };
  const q = (m.from ?? 0) + (m.sweep ?? TAU) * t;
  return { x: m.x + m.r * Math.cos(q), y: m.y + m.r * Math.sin(q) };
});
function touches(p, m) {
  if (m.shape === 'segment') {
    const dx = m.b.x - m.a.x, dy = m.b.y - m.a.y, t = Math.max(0, Math.min(1, ((p.x - m.a.x) * dx + (p.y - m.a.y) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(p.x - m.a.x - t * dx, p.y - m.a.y - t * dy) < 1e-6;
  }
  if (Math.abs(gap(p, m) - m.r) > 1e-6) return false;
  const t = (Math.atan2(p.y - m.y, p.x - m.x) - (m.from ?? 0) + 3 * TAU) % TAU;
  return t <= (m.sweep ?? TAU) + 1e-6 || t > TAU - 1e-6;
}
export const drawn = (m, all) => sample(m).every((p) => all.some((o) => touches(p, o))); // 这一笔已经在 all 里了

/* 绕 O 转一圈能分几份：[{ n, A, B }]，A、B 离 O 一样远，从 A 逆时针到 B 正好是 1/n 圈 */
export function turns({ points, crosses }, O) {
  const best = new Map(), all = crosses.length > 400 ? points : [...points, ...crosses];
  const ring = all.filter((p) => !near(p, O)).map((p) => ({ p, r: gap(p, O), t: Math.atan2(p.y - O.y, p.x - O.x) })).sort((a, b) => a.r - b.r);
  ring.forEach((a, i) => {
    for (let j = i + 1; j < ring.length && ring[j].r - a.r < 1e-9 * Math.max(1, a.r); j++) {
      const b = ring[j], d = (b.t - a.t + TAU) % TAU, [A, B, turn] = d <= Math.PI + 1e-9 ? [a.p, b.p, d] : [b.p, a.p, TAU - d], n = Math.round(TAU / turn);
      if (n < 2 || n > 60 || Math.abs(n * turn - TAU) > 1e-7) continue;
      const cost = !A.name + !B.name;              // 尽量用已经有名字的点，少写几行
      if (!(best.get(n)?.cost <= cost)) best.set(n, { n, A, B, cost });
    }
  });
  return [...best.values()].sort((a, b) => a.n - b.n);
}
