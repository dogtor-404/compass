/* 描边时手指一路滑过去：贴着哪条线走，在交叉的地方拐上了哪一条，滑过了哪几段。只管算，不碰页面。
 *
 * 手指总有些偏，单看离哪条线最近会认错。所以附近每条线都留一种走法，边滑边记它错了多少：离得远、
 * 方向不对都算错，拐弯也算一点，还得从交叉的地方旁边经过。最后错得最少的那种，就是用户想描的。
 * 坐标以 PQ 为 1，px 是一个单位有多少像素。 */
import { TAU, along, closest, gap, markOf, meets, pieceAt, pieces, same } from './aim.js';

const SPREAD = 8, SWAY = 5;                        // 手指大概偏这么多像素，每滑 10 像素算错 1；方向完全不对，每滑 10 像素算错这么多
const TURN = 4, ROUND = 12;                        // 拐一次弯算错这么多；经过交叉的地方时大概偏多少像素
const JUMP = 25;                                   // 错到比别的多这么多，就当是按错了，从现在这里重新算
const REACH = 60;                                  // 离得比这还远的线不用管
const AHEAD = 12;                                  // 看最近这么多像素，才知道手指往哪边走
const OVER = 14;                                   // 一段里滑过这么多像素，或者滑过一半，才算要它

export const off = (c, p) => gap(p, closest(markOf(c), p)); // p 离线 c 多远
const ahead = (c, d) => (c.type === 'circle' ? d - TAU * Math.round(d / TAU) : d);

/* 一种走法：c 正走在哪条线上，t0 从线上哪里开始，t 现在在哪，gone 沿着它走了多远，cost 错了多少，before 拐弯以前的那一截 */
const from = (c, p, cost, before = null) => { const t = along(c, p); return { c, t0: t, t, gone: 0, cost, before }; };
const walk = (w, p) => { const t = along(w.c, p); return { ...w, t, gone: w.gone + ahead(w.c, t - w.t) }; };
const now = (s, c) => s.curves.find((o) => o === c || same(o, c)); // 滑到一半稿子验算完了，线会换成新的

const nearby = (s, p, px) => s.curves.filter((c) => off(c, p) * px < REACH && pieces(s, c).length); // 直线上还没有两个点的，没有哪一段可描
export function start(s, p, px) { // 手指在 p 按下。s 是图上有什么，见 aim.js 的 survey
  return { s, trail: [p], ways: nearby(s, p, px).map((c) => from(c, p, ((off(c, p) * px) / SPREAD) ** 2 / 2)) };
}
export function step(w, s, p, px) { // 手指到了 p
  const last = w.trail.at(-1), gone = gap(p, last) * px, best = Math.min(...w.ways.map((o) => o.cost));
  if (gone < 1) return;
  if (w.s !== s) { w.s = s; w.ways = w.ways.map((o) => ({ ...o, c: now(s, o.c) })).filter((o) => o.c); }
  w.trail.push(p);
  const back = w.trail.findLast((q) => gap(q, p) * px > AHEAD) ?? w.trail[0], u = p.x - back.x, v = p.y - back.y;
  w.ways = nearby(s, p, px).map((c) => {
    const [x, y] = c.type === 'line' ? [c.dx, c.dy] : [c.y - p.y, p.x - c.x], aside = (u * y - v * x) ** 2 / ((x * x + y * y) * (u * u + v * v) || 1); // 手指走的方向偏了多少，0 到 1
    const way = arrive(w.ways, c, last, p, px) ?? null, next = way && way.cost < best + JUMP ? way : from(c, p, w.ways.length ? best + JUMP : 0);
    return { ...next, cost: next.cost + (gone / 10) * (((off(c, p) * px) / SPREAD) ** 2 + SWAY * aside) };
  });
}
function arrive(ways, c, last, p, px) { // 怎么走到 c 上来的最省：一直在上面，还是刚从别的线拐过来
  const path = { shape: 'segment', a: last, b: p }, stay = ways.find((o) => o.c === c);
  let way = stay && walk(stay, p);
  for (const o of ways) {
    if (o.c === c || o.cost + TURN >= (way?.cost ?? Infinity)) continue;
    for (const X of meets(o.c, c)) {
      const far = (gap(X, closest(path, X)) * px) / ROUND, cost = o.cost + TURN + far ** 2;
      if (far < 3 && cost < (way?.cost ?? Infinity)) way = walk(from(c, X, cost, walk(o, X)), p);
    }
  }
  return way;
}
export const onto = (w) => w.ways.reduce((a, b) => (b.cost < a.cost ? b : a), w.ways[0]); // 错得最少的走法；附近什么都没有就是空的

export function traced(w, s, px) { // 滑过了哪几段，一条线一样：[{ c, chosen 段号 }]。才滑了一点点，就是手指下面这一段
  const out = [], way = onto(w), end = way && now(s, way.c);
  for (let o = way; o; o = o.before) {
    const c = now(s, o.c), a = o.t0 + Math.min(0, o.gone), b = o.t0 + Math.max(0, o.gone);
    if (!c) continue;
    const k = (c.type === 'circle' ? c.r : 1) * px, had = out.find((x) => x.c === c)?.chosen, chosen = had ?? new Set(); // k：along 量出来的 1 有多少像素
    pieces(s, c).forEach((q, i) => {
      const over = Math.max(...(c.type === 'circle' ? [-TAU, 0, TAU] : [0]).map((e) => Math.min(b, q.to + e) - Math.max(a, q.from + e)));
      if (over * k > Math.min(OVER, ((q.to - q.from) * k) / 2)) chosen.add(i);
    });
    if (!had && chosen.size) out.unshift({ c, chosen });
  }
  return out.length || !end || !pieces(s, end).length ? out : [{ c: end, chosen: new Set([pieceAt(pieces(s, end), way.t)]) }];
}
