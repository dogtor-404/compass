/* 镜头：画面对着哪里、放多大，以及三种坐标怎么换。
 *   图形坐标  以 PQ 为 1，y 轴向上，检查器给的就是它
 *   画布坐标  P 在原点、PQ 长 100，y 轴向下。参考图也摆在这里
 *   屏幕坐标  像素，左上角是 (0, 0) */
import { fig, narrow } from '../dom.js';
import { aux } from '../state.js';
import { mix, bounds, finished } from './geometry.js';

export const origin = { x: 0, y: 0 }, unit = { x: 100, y: 0 }; // P 在画布上的位置，从 P 到 Q 的向量。始终正着放
export const size = { W: 0, H: 0 };                // 画面有多少像素

export let cam = null;                             // 画面中心的画布坐标，和每像素多少单位。null：下次画的时候重新取景
export let moved = false;                          // 用户自己移动过画面，就不再自动取景
export function hold() { moved = true; }
export function follow() { moved = false; }
export function refit() { if (!moved) cam = null; }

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

/* 取景。close：拉近到成图；否则给辅助线留位置。more：还要留在画面里的画布坐标 */
export function fit(close, more) {
  const box = bounds(true, aux), [x, y, w, h] = close ? finished().box : [box.x0, -box.y1, box.x1 - box.x0, box.y1 - box.y0];
  const all = [toCanvas(x, -y), toCanvas(x + w, -y), toCanvas(x, -y - h), toCanvas(x + w, -y - h), ...more];
  const xs = all.map((a) => a.x), ys = all.map((a) => a.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), mid = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  if (close) { cam = { ...mid, k: Math.max((x1 - x0) / size.W, (y1 - y0) / size.H) / 0.84 }; return; }
  const top = narrow.matches ? 20 : 30, side = narrow.matches ? 24 : 40;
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
