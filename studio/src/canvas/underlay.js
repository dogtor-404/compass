/* 参考图摆在画布的哪里。作图不动，由参考图移动、转动、缩放来配合它。
 * 还没开始画，参考图整张摆在中间；一步步画的时候，缩在角上当目标；画到最后一步，才淡淡垫在作图下面对照。
 * 参考图上的位置以像素为单位。放到画布上时先放大 ref.k 倍，再转 ref.a，最后移到 (ref.x, ref.y)。 */
import { $ } from '../dom.js';
import { ref, at, hand, shown } from '../state.js';
import { lastStep } from '../timeline.js';
import { bounds } from './geometry.js';
import { cam, size, unit, toCanvas, toScreen } from './camera.js';

export function onCanvas(p) {
  const c = Math.cos(ref.a) * ref.k, s = Math.sin(ref.a) * ref.k;
  return { x: ref.x + p.x * c - p.y * s, y: ref.y + p.x * s + p.y * c };
}
export function onRef(p) {
  const c = Math.cos(ref.a) / ref.k, s = Math.sin(ref.a) / ref.k, x = p.x - ref.x, y = p.y - ref.y;
  return { x: x * c + y * s, y: y * c - x * s };
}

export function place() { // 比对之前先正着放，对准中间
  if (ref.beside) return;
  if (ref.P) { pin(); return; }
  const b = bounds(false), w = Math.max(b.x1 - b.x0, 0.5), h = Math.max(b.y1 - b.y0, 0.5), mid = toCanvas((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
  ref.a = 0; ref.k = (Math.max(w / ref.w, h / ref.h) * unit.x) / 0.7;
  ref.x = mid.x - (ref.w / 2) * ref.k; ref.y = mid.y - (ref.h / 2) * ref.k;
}
function pin() { // 知道 P、Q 在图上哪里：直接按这两个点对好，不用比对
  const dx = ref.Q[0] - ref.P[0], dy = ref.Q[1] - ref.P[1], to = toCanvas(0, 0);
  ref.k = unit.x / Math.hypot(dx, dy); ref.a = -Math.atan2(dy, dx); ref.x = ref.y = 0;
  const from = onCanvas({ x: ref.P[0], y: ref.P[1] });
  ref.x = to.x - from.x; ref.y = to.y - from.y;
}
export function shift(r) { // r 说的是描边该往哪里挪，参考图就反着挪
  const c = { x: r.cx + 0.5, y: r.cy + 0.5 }, to = onCanvas(c);
  ref.k /= r.zoom; ref.a -= r.turn; ref.x = ref.y = 0;
  const from = onCanvas({ x: c.x + r.x, y: c.y + r.y });
  ref.x = to.x - from.x; ref.y = to.y - from.y;
}

export function inked() { // 参考图上的边缘占了多大地方：取一千来个点，换成画布坐标
  if (!ref?.k || !ref.edge) return [];
  const { at } = ref.edge, n = Math.min(1000, at.length);
  ref.some ||= Array.from({ length: n }, (_, i) => at[Math.floor((i * at.length) / n)]).map((i) => ({ x: (i % ref.w) + 0.5, y: Math.floor(i / ref.w) + 0.5 }));
  return ref.some.map(onCanvas);
}

export function overlay() { // 跟着镜头摆好
  const view = $('fig').parentNode.classList, first = !!ref && !at && !hand, last = !!ref?.k && !first && at >= lastStep() && (!hand || (!!shown.strokes.length && !!(ref.P || ref.sure))); // 动手画的时候，刚描一两段放哪里都像，有一半对得上了才垫
  const from = ref && view.contains('target') && !first && !last && picture();
  view.toggle('target', first); view.toggle('laid', last); view.toggle('beside', !!ref?.beside);
  if (from) shrink(from);
  if (!ref?.k) return;
  const p = toScreen(ref);
  $('refimg').style.transform = `translate(${p.x}px,${p.y}px) rotate(${ref.a}rad) scale(${ref.k / cam.k})`;
  $('under').style.clipPath = Math.abs(Math.sin(2 * ref.a)) > 0.02 ? crop() : ''; // 照片转正以后纸边是歪的，只露出图案这一块
}
function picture() { // 角上或中间那张参考图，实际画出来的地方
  const { left, top, width, height } = $('aside').getBoundingClientRect(), k = Math.min(width / ref.w, height / ref.h), mid = $('under').parentNode.classList.contains('target');
  return { x: left + (mid ? (width - ref.w * k) / 2 : width - ref.w * k), y: top + (mid ? (height - ref.h * k) / 2 : 0), k, left, top };
}
function shrink(from) { // 开始画了：参考图从中间缩到角上，看得出是同一张
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const to = picture(), k = from.k / to.k;
  $('aside').animate([{ transformOrigin: '0 0', transform: `translate(${from.x - to.left - (to.x - to.left) * k}px,${from.y - to.top - (to.y - to.top) * k}px) scale(${k})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: 450, easing: 'ease-in-out' });
}
function crop() {
  const q = inked().map(toScreen);
  if (!q.length) return '';
  const xs = q.map((a) => a.x), ys = q.map((a) => a.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const m = 0.05 * Math.max(x1 - x0, y1 - y0);
  return `inset(${y0 - m}px ${size.W - x1 - m}px ${size.H - y1 - m}px ${x0 - m}px round 6px)`;
}
