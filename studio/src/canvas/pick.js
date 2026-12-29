/* 屏幕上这个位置点到了哪一个：先点，再描边，最后线和圆。返回 { id }、{ k } 或 null，见 state.js 的 picked。 */
import { fig } from '../dom.js';
import { shown, frames, at, picked } from '../state.js';
import { TAU, sweepOf, reach } from './geometry.js';
import { eye, sx, sy } from './camera.js';
import { states } from './appearance.js';

export function pick(e) {
  const box = fig.getBoundingClientRect(), x = e.x - box.left, y = e.y - box.top;
  const st = states(at, picked), n = shown.objects.length, seen = shown.objects.filter((ob) => st[ob.id]);
  const dots = seen.filter((ob) => ob.type === 'point'), curves = seen.filter((ob) => ob.type !== 'point');
  const inks = shown.strokes.map((s, k) => ({ s, k })).filter(({ k }) => st[n + k] || frames[at].final);
  return nearest(dots.map((ob) => [{ id: ob.id }, toPoint(ob, x, y)]), 12)
    || nearest(inks.map(({ s, k }) => [{ k }, toInk(s, x, y)]), 8)
    || nearest(curves.map((ob) => [{ id: ob.id }, toCurve(ob, x, y)]), 8);
}
// 离得最近、又在 reach 像素以内的那个
const nearest = (list, reach) => list.reduce((best, [hit, d]) => (d <= best[1] ? [hit, d] : best), [null, reach])[0];

/* 屏幕上的 (x, y) 离它几像素 */
const toPoint = (ob, x, y) => Math.hypot(x - sx(ob.x, ob.y), y - sy(ob.x, ob.y));
function toCurve(ob, x, y) {
  if (ob.type === 'circle') return Math.abs(toPoint(ob, x, y) - ob.r * eye.s);
  const dx = ob.dx * eye.ax + ob.dy * eye.ay, dy = ob.dx * eye.ay - ob.dy * eye.ax;
  const X = x - sx(ob.x, ob.y), Y = y - sy(ob.x, ob.y), n = Math.hypot(ob.dx, ob.dy) * eye.s, t = (X * dx + Y * dy) / n / n, [t0, t1] = reach(ob);
  return t < t0 || t > t1 ? Infinity : Math.abs(X * dy - Y * dx) / n; // 只有画出来的那一段能点
}
function toInk(s, x, y) {
  const on = shown.objects[s.on];
  if (s.shape === 'circle') return toCurve(on, x, y);
  const [A, B] = s.ends.map((id) => shown.objects[id]), tip = Math.min(toPoint(A, x, y), toPoint(B, x, y));
  if (s.shape === 'arc') { // 在弧张开的那一侧就算到圆的距离，否则算到端点的
    const [from, sweep] = sweepOf(s), turn = eye.turn - Math.atan2(y - sy(on.x, on.y), x - sx(on.x, on.y));
    return (((turn - from) % TAU) + TAU) % TAU <= sweep ? toCurve(on, x, y) : tip;
  }
  const ax = sx(A.x, A.y), ay = sy(A.x, A.y), dx = sx(B.x, B.y) - ax, dy = sy(B.x, B.y) - ay;
  const t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
  return t < 0 || t > 1 ? tip : Math.hypot(x - ax - t * dx, y - ay - t * dy);
}
