/* 在画面上拖动、缩放和点选。动手画的时候，点和滑先交给 hand/finger.js，它不要的才是拖动。 */
import { $, fig } from '../dom.js';
import { frames, hand } from '../state.js';
import { draw, select } from '../player.js';
import { cam, fromPointer, pan, zoom, hold, follow, refit, sizeUp } from './camera.js';
import { fresh, stale, render } from './render.js';
import { pick } from './pick.js';
import { held, press, slide, release, letGo, hover as aimAt, leave, tapNothing } from '../hand/finger.js';

const TAP = 4;                                     // 手指动了不到 4 像素算点一下
const touch = new Map();                           // 按着的手指
let grab = null, gone = 0;                         // 从哪里按下的，一共走了多远

function down(e) {
  fig.setPointerCapture(e.pointerId);
  touch.set(e.pointerId, e);
  gone = touch.size > 1 ? 99 : 0;
  grab = { x: e.clientX, y: e.clientY };
  if (held) letGo();                               // 又放上来一根手指：是要缩放，不是要点
  else if (hand && touch.size === 1) press(e);
}
function move(e) {
  const was = touch.get(e.pointerId);
  if (!was) { if (e.pointerType === 'mouse') hover(e); return; }
  const dx = e.clientX - was.clientX, dy = e.clientY - was.clientY;
  if (held) { touch.set(e.pointerId, e); slide(e); return; }
  if (!cam) { touch.set(e.pointerId, e); return; } // 正要重新取景，等画出来再动
  gone += Math.hypot(dx, dy);
  if (touch.size === 2) pinch(e, was, dx, dy);
  else if (gone > TAP) { pan(dx, dy); hold(); }
  touch.set(e.pointerId, e);
  if (gone > TAP) draw();
}
function pinch(e, was, dx, dy) { // 两指：按间距缩放，跟着中点移动
  const other = [...touch.entries()].find(([id]) => id !== e.pointerId)[1];
  const apart = (a) => Math.hypot(a.clientX - other.clientX, a.clientY - other.clientY);
  if (apart(e) > 10) zoom(fromPointer({ clientX: (e.clientX + other.clientX) / 2, clientY: (e.clientY + other.clientY) / 2 }), apart(was) / apart(e));
  pan(dx / 2, dy / 2);
}
function up(e) {
  touch.delete(e.pointerId);
  if (held) { if (e.type === 'pointerup') release(); else letGo(); } else if (gone <= TAP && e.type === 'pointerup' && grab && frames.length) { if (hand) tapNothing(e); else select(pick(grab)); }
  if (!touch.size) grab = null;
}
function wheel(e) {
  e.preventDefault();
  if (!cam) return;
  zoom(fromPointer(e), Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)));
  draw();
}

let hovering = 0;
function hover(e) { // 鼠标移到能点的东西上，换成手指
  if (hand) return aimAt(e);
  const p = { x: e.clientX, y: e.clientY };
  hovering ||= requestAnimationFrame(() => { hovering = 0; fig.style.cursor = frames.length && fresh && pick(p) ? 'pointer' : ''; });
}

function measure() {
  sizeUp(); refit(); stale(); render();            // 尺寸变了当场重画，不等下一帧，免得闪一下拉伸的旧图
}

export function mountGestures() {
  fig.onpointerdown = down; fig.onpointermove = move; fig.onpointerup = fig.onpointercancel = up;
  fig.addEventListener('wheel', wheel, { passive: false });
  $('fit').onclick = $('whole').onclick = () => { follow(); refit(true); draw(); };
  fig.onpointerleave = leave;
  new ResizeObserver(measure).observe(fig);
}
