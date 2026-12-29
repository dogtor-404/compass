/* 镜头：画面对着哪里、放多大，以及三种坐标怎么换。
 *   图形坐标  以 PQ 为 1，y 轴向上，检查器给的就是它
 *   画布坐标  P 在原点、PQ 长 100，y 轴向下。参考图也摆在这里
 *   屏幕坐标  像素，左上角是 (0, 0) */
import { $, fig, narrow } from '../dom.js';
import { aux, hand } from '../state.js';
import { mix, bounds, finished } from './geometry.js';

export const origin = { x: 0, y: 0 }, unit = { x: 100, y: 0 }; // P 在画布上的位置，从 P 到 Q 的向量。始终正着放
export const size = { W: 0, H: 0 };                // 画面有多少像素
export function sizeUp() { size.W = fig.clientWidth; size.H = fig.clientHeight; }

export let cam = null;                             // 画面中心的画布坐标，和每像素多少单位。null：下次画的时候重新取景
export let moved = false;                          // 用户自己移动过画面，就不再自动取景
export function hold() { moved = true; back = null; }
export function follow() { moved = false; back = null; }
export function anew() { follow(); cam = was = null; } // 换了一份稿子：从头取景，和上一份看到哪里没有关系
export function refit(anyway) { // 动手画的时候，画的东西还装得下就不动，免得要点的地方老是跑；anyway 是一定要重新取景
  if (moved || (hand && !anyway && roomy())) return;
  was = cam ?? was; cam = null;
}

export const toCanvas = (x, y) => ({ x: origin.x + x * unit.x + y * unit.y, y: origin.y + x * unit.y - y * unit.x });
export function fromPointer(e) {
  const r = fig.getBoundingClientRect();
  return { x: cam.x + (e.clientX - r.left - r.width / 2) * cam.k, y: cam.y + (e.clientY - r.top - r.height / 2) * cam.k };
}
export const toScreen = (c) => ({ x: (c.x - cam.x) / cam.k + size.W / 2, y: (c.y - cam.y) / cam.k + size.H / 2 });

/* 图形坐标直接换成屏幕坐标。画图时用得最多，先由 look 按镜头算好 */
export const eye = { x: 0, y: 0, ax: 1, ay: 0, s: 1, turn: 0 };
export function look() {
  const p = toScreen(origin);
  eye.x = p.x; eye.y = p.y;
  eye.ax = unit.x / cam.k; eye.ay = unit.y / cam.k;
  eye.s = Math.hypot(eye.ax, eye.ay); eye.turn = Math.atan2(unit.y, unit.x);
}
export const sx = (x, y) => eye.x + x * eye.ax + y * eye.ay;
export const sy = (x, y) => eye.y + x * eye.ay - y * eye.ax;

export function across(l) { // 直线 l 横穿整个画面，要从哪里画到哪里，两头都在画面外。返回的 [t0, t1] 和 geometry.js 的 reach 一样
  const u = l.dx * eye.ax + l.dy * eye.ay, v = l.dx * eye.ay - l.dy * eye.ax, n = Math.hypot(u, v);
  const mid = ((size.W / 2 - sx(l.x, l.y)) * u + (size.H / 2 - sy(l.x, l.y)) * v) / n, far = Math.hypot(size.W, size.H) / 2 + 9;
  return [(mid - far) / n, (mid + far) / n];
}

/* 动手画时要点的挤在一起：凑近一点看，点完自己退回原来的样子。p：屏幕上哪里；k：一像素缩成原来的几成 */
let back = null;                                   // 凑近之前的镜头，和那时候 moved 是什么
export const canPeek = () => !!cam && eye.s < 2e4; // 已经放得够大了，再放也分不开
export function peek(p, k) {
  back ??= { cam, moved }; was = cam;
  cam = { x: cam.x + (p.x - size.W / 2) * cam.k, y: cam.y + (p.y - size.H / 2) * cam.k, k: cam.k * k };
  moved = true;
}
export function stepBack() {
  if (!back) return false;
  was = cam; ({ cam, moved } = back); back = null;
  return true;
}

/* 动手画的取景：一开始就给头两个圆留好地方，后来画大了才往后退 */
function desk() {
  const b = bounds(true);
  return { x0: Math.min(-1, b.x0), x1: Math.max(2, b.x1), y0: Math.min(-1, b.y0), y1: Math.max(1, b.y1) };
}
let was = null, fitted = 0;                        // was：重新取景之前的镜头；fitted：上次取景时画的东西有多大
const spanOf = (b) => Math.max(b.x1 - b.x0, b.y1 - b.y0);
function roomy() {
  if (!cam || !size.W) return false;
  const b = desk(), at = [[b.x0, b.y0], [b.x1, b.y1]].map(([x, y]) => toScreen(toCanvas(x, y)));
  return at.every((p) => p.x > 18 && p.y > 18 && p.x < size.W - 18 && p.y < size.H - 18) && spanOf(b) > 0.6 * fitted;
}
export function glide() { // 镜头换过了：画面从原来的样子滑过去，看得出是同一张图
  const a = was, k = a && cam.k / a.k;
  was = null;
  if (!a || matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(k - 1) < 0.01) return;
  const from = `translate(${(cam.x - a.x) / a.k}px,${(cam.y - a.y) / a.k}px) scale(${k})`;
  for (const el of [$('pic'), $('under')]) el.animate([{ transform: from }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.3,0,.2,1)' });
}

/* 取景。close：拉近到成图；否则给辅助线留位置。more：还要留在画面里的画布坐标 */
export function fit(close, more) {
  const box = hand ? desk() : bounds(true, aux), [x, y, w, h] = close ? finished().box : [box.x0, -box.y1, box.x1 - box.x0, box.y1 - box.y0];
  const all = [toCanvas(x, -y), toCanvas(x + w, -y), toCanvas(x, -y - h), toCanvas(x + w, -y - h), ...more];
  const xs = all.map((a) => a.x), ys = all.map((a) => a.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), mid = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  if (close) { cam = { ...mid, k: Math.max((x1 - x0) / size.W, (y1 - y0) / size.H) / 0.84 }; return; }
  const top = hand ? 26 : narrow.matches ? 20 : 30, side = hand ? 26 : narrow.matches ? 24 : 40; // 动手画时每个点都写着名字，边上的也得露全
  fitted = spanOf(box);
  cam = { ...mid, k: Math.max((x1 - x0) / (size.W - 2 * side), (y1 - y0) / Math.max(60, size.H - 2 * top), 1e-6) };
}
export function fitPart(t, more, paint) { // 往成图拉近 t 成，画完再回到原来的镜头
  const from = cam;
  fit(true, more);
  cam = { x: mix(from.x, cam.x, t), y: mix(from.y, cam.y, t), k: from.k * (cam.k / from.k) ** t };
  look(); paint();
  cam = from; look();
}

export function pan(dx, dy) { cam.x -= dx * cam.k; cam.y -= dy * cam.k; }
export function zoom(p, by) { cam = { x: p.x + (cam.x - p.x) * by, y: p.y + (cam.y - p.y) * by, k: cam.k * by }; moved = true; }
