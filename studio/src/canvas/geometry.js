/* 图形本身的几何，以 PQ 为 1，y 轴向上。和镜头、屏幕无关。 */
import outline from '../../outline.js';
import { shown } from '../state.js';

export const TAU = 2 * Math.PI;
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// 弧的起点角，和逆时针转过的角
export function sweepOf(s) {
  const on = shown.objects[s.on], [A, B] = s.ends.map((id) => shown.objects[id]), from = Math.atan2(A.y - on.y, A.x - on.x);
  return [from, (Math.atan2(B.y - on.y, B.x - on.x) - from + 2 * TAU) % TAU];
}

/* 直线画多长：只画到稿子里在它上面的点，两头各多出一点，像用尺子画的，不横穿整张纸。
 * 返回 [t0, t1]，t 处的位置是 (x + t·dx, y + t·dy)。只管画面，和验算无关 */
export function reach(l) {
  shown.reach ||= [];
  return shown.reach[l.id] ||= measure(l);
}
function measure(l) {
  const n = Math.hypot(l.dx, l.dy), along = (p) => ((p.x - l.x) * l.dx + (p.y - l.y) * l.dy) / n / n;
  const off = (p) => Math.abs((p.x - l.x) * l.dy - (p.y - l.y) * l.dx) / n, points = shown.objects.filter((ob) => ob.type === 'point' && ob.x !== undefined);
  let ts = shown.own.has(l.id) ? points.filter((p) => shown.own.has(p.id) && off(p) < 1e-7).map(along) : [];
  if (Math.max(...ts) - Math.min(...ts) < 1e-6 || ts.length < 2) ts = ts.concat(points.filter((p) => l.from.includes(p.id) || p.from.includes(l.id)).map(along));
  const b = bounds(false), more = (0.05 * Math.hypot(b.x1 - b.x0, b.y1 - b.y0)) / n;
  return [Math.min(...ts) - more, Math.max(...ts) + more];
}

// 描边连成的线稿，见 outline.js。算过就记在结果上
export const finished = () => (shown.finished ||= outline(shown));

// 图形占多大地方。all：辅助圆也算进去；inner：连库函数里面的一起算，见 timeline.js 的 whole
function spread(all, inner) {
  const xs = [], ys = [], put = (x, y) => { xs.push(x); ys.push(y); };
  const round = (c) => { put(c.x - c.r, c.y - c.r); put(c.x + c.r, c.y + c.r); };
  for (const ob of shown.objects) {
    if (ob.x === undefined || !(inner ? shown.whole : shown.own).has(ob.id)) continue;
    if (ob.type === 'point') put(ob.x, ob.y);
    if (ob.type === 'circle' && all) round(ob);
  }
  for (const s of shown.strokes) { // 描边的两端、弧的最高最低最左最右处也算，搬过去的那几份没有名字，全靠这里
    const c = shown.objects[s.on];
    if (s.shape === 'circle') { round(c); continue; }
    s.ends.forEach((id) => put(shown.objects[id].x, shown.objects[id].y));
    if (s.shape !== 'arc') continue;
    const [from, sweep] = sweepOf(s);
    for (let q = 0; q < 4; q++) {
      if (((q * TAU) / 4 - from + 2 * TAU) % TAU < sweep) put(c.x + c.r * [1, 0, -1, 0][q], c.y + c.r * [0, 1, 0, -1][q]);
    }
  }
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}
export function bounds(all, inner) {
  const b = spread(all, inner);
  if (!inner) return b;
  const [x, y, w, h] = finished().box, far = 1.8 * Math.max(w, h), cx = x + w / 2, cy = -y - h / 2; // 有的辅助圆特别大，只取到成图的 3.6 倍，不然成图小得看不清
  return { x0: Math.max(b.x0, cx - far), x1: Math.min(b.x1, cx + far), y0: Math.max(b.y0, cy - far), y1: Math.min(b.y1, cy + far) };
}
