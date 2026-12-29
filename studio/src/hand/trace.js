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
const HALFWAY = 1.5, PLAIN = 0.7;                  // 滑进一段 14 像素就算要它；没起过名字的交点，比有名字的多算这么多错
const CLOSE = 30, DOUBT = 2;                       // 起落的地方多少像素以内的交点才算；错得差不到这么多，就是分不清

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

/* 滑过了哪几段：[{ c, chosen 段号 }]，一条线一样。才滑了一点点，就是手指下面这一段 */
export function traced(w, s, px, blur) {
  const r = read(w, s, px, blur), run = r ? gather(s, r.legs, r.ends.map(([x]) => x)) : [], way = onto(w), c = way && now(s, way.c);
  return run.length || !c || !pieces(s, c).length ? run : [{ c, chosen: new Set([pieceAt(pieces(s, c), way.t)]) }];
}
/* 起手、松手的地方旁边有好几个交点，分不清要停在哪个：返回 { loose: [{ first 是不是起手那头, at 可能是哪几个 }], cut }，
 * cut 按用户点的那几个重新算一遍滑过了哪几段。都说得准就返回 null。still：松手前停住看清楚了，那一头不用问 */
export function unsure(w, s, px, blur, still) {
  const r = read(w, s, px, blur);
  if (!r || !gather(s, r.legs, r.ends.map(([x]) => x)).length) return null;
  const loose = r.ends.map((list, i) => ({ first: !i, at: [...new Set(list.filter((x) => x.p && x.far < CLOSE && x.cost - list[0].cost < DOUBT).map((x) => x.p))] })).filter(({ first, at }) => at.length > 1 && (first || !still));
  return loose.length ? { loose, cut: (picked) => gather(s, r.legs, r.ends.map((list, i) => { const k = loose.findIndex(({ first }) => first === !i); return list.find((x) => x.p && x.p === picked[k]) ?? list[0]; })) } : null;
}
function read(w, s, px, blur = SPREAD) { // 走法拆成一截一截：legs 每一截从线上的 a 走到 b；ends 一头一尾各可能停在哪个交点，最像的在前
  const legs = [];
  for (let o = onto(w); o; o = o.before) { const c = now(s, o.c); if (c && pieces(s, c).length) legs.unshift({ c, a: o.t0, b: o.t0 + o.gone, go: Math.sign(o.gone) || 1 }); }
  const u = legs[0], v = legs.at(-1);
  return u && { legs, ends: [stops(s, u.c, u.a, -u.go, px, blur), stops(s, v.c, v.b, v.go, px, blur)] };
}
function gather(s, legs, [head, tail]) { // 从 head 到 tail 盖住了哪几段。中间拐弯的地方本来就是交点
  const out = [], slack = 1e-6;
  legs.forEach((o, i) => {
    const a = i ? o.a : head.t, b = i < legs.length - 1 ? o.b : tail.t, had = out.find((x) => x.c === o.c), chosen = had?.chosen ?? new Set();
    if ((b - a) * o.go > slack) pieces(s, o.c).forEach((q, j) => { if (laps(o.c).some((e) => q.from + e >= Math.min(a, b) - slack && q.to + e <= Math.max(a, b) + slack)) chosen.add(j); });
    if (!had && chosen.size) out.push({ c: o.c, chosen });
  });
  return out;
}
const laps = (c) => (c.type === 'circle' ? [-2 * TAU, -TAU, 0, TAU, 2 * TAU] : [0]); // 圆上转过一圈，角度又从头数
/* 手指在线 c 的 t 处起落，go 往外是哪个方向：可能是哪个交点，按错得多少排。有名字的先挑。
 * 离得都远，就是停在一段的中间，这一整段都要，算到往外的下一个交点 */
function stops(s, c, t, go, px, blur) {
  const k = (c.type === 'circle' ? c.r : 1) * px, list = pieces(s, c), ends = c.type === 'circle' ? list : [...list, { a: list.at(-1).b, from: list.at(-1).to }]; // k：线上的 1 有多少像素
  const cuts = laps(c).flatMap((e) => ends.map((q) => ({ p: q.a, t: q.from + e }))), out = cuts.filter((x) => (x.t - t) * go > 0), next = out.length ? out.reduce((x, y) => ((y.t - x.t) * go < 0 ? y : x)) : null;
  return cuts.map((x) => {
    const far = Math.abs(x.t - t) * k, off = far ** 2 / 2 / blur ** 2;
    return { ...x, far, cost: (x === next ? Math.min(off, HALFWAY) : off) + (x.p?.name ? 0 : PLAIN) };
  }).sort((x, y) => x.cost - y.cost);
}
