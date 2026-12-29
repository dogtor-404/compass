/* 名字放哪里。先放正在用的；要求显示所有点时，再按作出来的先后放其余的，挤不下或者会盖住描边的先不写，放大或点中就会出现。 */
import { $ } from '../dom.js';
import { shown, frames, deep, hand } from '../state.js';
import { TAU, mix, sweepOf, bounds, reach } from './geometry.js';
import { size, eye, sx, sy } from './camera.js';
import { theme, REST, USE, NOW, KIN } from './appearance.js';
import { TOP } from './layers.js';
import { rings } from '../hand/paint.js';

const HALF = 9;                                    // 名字的一半高
const widths = new Map();                          // 名字的一半宽，量过就记着，换了字体再量
export const forgetWidths = () => widths.clear();
function halfWidth(name) {
  if (!widths.has(name)) widths.set(name, TOP.measureText(name).width);
  return widths.get(name) / 2 + 1;
}

/* 返回 Map：东西的编号 → { name, x, y, c 颜色, a 明暗 } */
export function labels(st, i) {
  const out = new Map();
  if ($('lab').ariaPressed !== 'true' && !hand) return out;
  const f = frames[i], room = makeRoom(hand && shown.objects.filter((ob) => ob.type === 'point' && st[ob.id]));
  const put = (ob, must, over) => { // must：挤不下也要写；over：可以盖住描边
    const s = st[ob.id], w = halfWidth(ob.name), box = ([x, y]) => [x - w, y - HALF, x + w, y + HALF];
    const near = spotsFor(ob).filter(([x, y]) => x > -40 && y > -20 && x < size.W + 40 && y < size.H + 20);
    if (!near.length) return;
    const free = near.filter((q) => room.free(box(q)));
    const spot = free.find((q) => room.open(box(q)) && room.clear(box(q))) || (hand && free.find((q) => room.open(box(q)))) || free.find((q) => room.clear(box(q))) || (must || over ? free[0] : null) || (must ? near[0] : null);
    if (!spot) return;
    room.take(box(spot));
    const c = s === NOW ? theme.red : ob.type === 'point' ? theme.ink : theme.pencil;
    out.set(ob.id, { name: ob.name, x: spot[0], y: spot[1], c, a: s === REST ? 0.7 : 1 });
  };
  const inside = (ob) => shown.own.has(ob.id) || (f.inner && deep) || st[ob.id] >= KIN; // 库函数里的临时名字不写，免得和稿子里的混
  const strong = shown.objects.filter((ob) => st[ob.id] >= USE && inside(ob));
  for (const ob of strong) if (ob.type === 'point') put(ob, !(st[ob.id] === NOW && shown.tick[ob.id] !== undefined)); // 一排刻度的名字挤不下就算了
  for (const ob of strong) if (ob.type !== 'point') put(ob, true);
  for (const ob of shown.objects) if (ob.type === 'point' && st[ob.id] === REST && shown.own.has(ob.id)) put(ob, false, hand);
  return out;
}

function spotsFor(ob) { // 可以放名字的几个位置，越靠前越好
  if (ob.type === 'circle') {
    const from = ob.id * 0.9 + 0.7;
    return [0, 2.1, 4.2].map((e) => [ob.x + ob.r * Math.cos(from + e), ob.y + ob.r * Math.sin(from + e)]).map((q) => [sx(...q), sy(...q)]);
  }
  if (ob.type === 'line') return [0.42, 0.75, 0.9, 0.15].map((e) => mix(...reach(ob), e)).map((t) => [ob.x + ob.dx * t, ob.y + ob.dy * t]).map((q) => [sx(...q), sy(...q) - 14]);
  shown.mid ||= ((b) => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2])(bounds(false));
  // 点的名字先往图形外面放，再试上下左右，最后试四个角
  const x = sx(ob.x, ob.y), y = sy(ob.x, ob.y), mx = sx(...shown.mid), my = sy(...shown.mid), n = Math.hypot(x - mx, y - my);
  const vx = n > 1 ? (x - mx) / n : 0, vy = n > 1 ? (y - my) / n : 1;
  return [
    [x + vx * 17, y + vy * 17], [x, y - 17], [x, y + 17], [x - vy * 17, y + vx * 17], [x + vy * 17, y - vx * 17],
    ...[[1, -1], [1, 1], [-1, -1], [-1, 1]].map(([a, b]) => [x + a * 20, y + b * 15]),
  ];
}

/* 地方占了没有。free：不压着别的名字；clear：不盖住描边；open：不盖住别的点；take：占下来。方框是 [左, 上, 右, 下] */
function makeRoom(dots) { // dots：动手画时要点的那些点，还没起名字的交点也要让开
  const ink = covered(), taken = new Map();        // 按 40 像素的格子记下占用，只和邻近的比
  const spots = dots && [...dots.map((p) => [sx(p.x, p.y), sy(p.x, p.y), 2, 0]), ...rings().map(({ x, y }) => [x, y, 5, 1])];
  const cells = (b) => cellsIn(b, 40), hit = (b, c) => b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1];
  return {
    free: (b) => !cells(b).some((key) => taken.get(key)?.some((c) => hit(b, c))),
    open: ([x0, y0, x1, y1]) => !spots || !spots.some(([x, y, w, h]) => x > x0 - w && x < x1 + w && y > y0 - h && y < y1 + h),
    clear: ([x0, y0, x1, y1]) => !cellsIn([x0 + 3, y0 + 3, x1 - 3, y1 - 3], 8).some((key) => ink.has(key)), // 字的四周留了空，往里收 3 像素再比
    take: (b) => cells(b).forEach((key) => { if (taken.has(key)) taken.get(key).push(b); else taken.set(key, [b]); }),
  };
}
const cellKey = (x, y) => x * 4096 + y;
function cellsIn([x0, y0, x1, y1], step) {
  const out = [];
  for (let x = Math.floor(x0 / step); x <= x1 / step; x++) for (let y = Math.floor(y0 / step); y <= y1 / step; y++) out.push(cellKey(x, y));
  return out;
}

let inkMap = { key: '', of: null, set: null };
function covered() { // 描边占了哪些 8 像素的小格。镜头不变就不重算
  const key = [eye.x, eye.y, eye.s, eye.turn, size.W, size.H].join();
  if (inkMap.key === key && inkMap.of === shown) return inkMap.set;
  const set = new Set(), put = (x, y) => {
    const X = sx(x, y), Y = sy(x, y);
    if (X > -20 && Y > -20 && X < size.W + 20 && Y < size.H + 20) set.add(cellKey(Math.floor(X / 8), Math.floor(Y / 8)));
  };
  const count = (length) => Math.min(3000, Math.ceil((length * eye.s) / 6));
  for (const s of shown.strokes) {
    const on = shown.objects[s.on];
    if (s.shape === 'segment') {
      const [A, B] = s.ends.map((id) => shown.objects[id]), n = count(Math.hypot(B.x - A.x, B.y - A.y));
      for (let i = 0; i <= n; i++) put(mix(A.x, B.x, i / n), mix(A.y, B.y, i / n));
    } else {
      const [from, sweep] = s.shape === 'circle' ? [0, TAU] : sweepOf(s), n = count(on.r * sweep);
      for (let i = 0; i <= n; i++) put(on.x + on.r * Math.cos(from + (sweep * i) / n), on.y + on.r * Math.sin(from + (sweep * i) / n));
    }
  }
  inkMap = { key, of: shown, set };
  return set;
}
