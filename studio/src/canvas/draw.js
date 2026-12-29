/* 一笔一笔怎么画：直线、圆、描边、点和名字。g 是画在哪一层，st 是样子，q 是画出几成。 */
import { shown } from '../state.js';
import { TAU, mix, sweepOf } from './geometry.js';
import { size, eye, sx, sy } from './camera.js';
import { theme, rgb } from './appearance.js';

function setPen(g, st) { g.globalAlpha = st.a; g.strokeStyle = rgb(st.c); g.lineWidth = st.w; }

// 圆规落笔的地方：圆规量的那个点；半径从别处量来时，用那段距离的方向
function penAngle(c) {
  const f = c.from.map((id) => shown.objects[id]), a = f.length === 3 ? f[1] : f[0], b = f.at(-1);
  return Math.atan2(b.y - a.y, b.x - a.x);
}
function arc(g, c, from, sweep) {
  const x = sx(c.x, c.y), y = sy(c.x, c.y), r = c.r * eye.s, a = eye.turn - from;
  g.beginPath();
  if (sweep >= TAU) { g.arc(x, y, r, 0, TAU); g.closePath(); } else g.arc(x, y, r, a, a - sweep, true);
  g.stroke();
}
const circle = (g, c, q) => arc(g, c, q < 1 ? penAngle(c) : 0, TAU * q);

export function drawCurve(g, ob, st, q = 1) { // 辅助的直线和圆
  if (!st.a || q <= 0) return;
  setPen(g, st);
  if (ob.type === 'circle') circle(g, ob, q); else line(g, ob, q);
}
function line(g, ob, q) { // 直线只画看得见的那一段，尺子从画面一边推到另一边
  const x = sx(ob.x, ob.y), y = sy(ob.x, ob.y), n = Math.hypot(ob.dx, ob.dy) * eye.s;
  const dx = (ob.dx * eye.ax + ob.dy * eye.ay) / n, dy = (ob.dx * eye.ay - ob.dy * eye.ax) / n;
  let t0 = -Infinity, t1 = Infinity;
  for (const [v, d, m] of [[x, dx, size.W], [y, dy, size.H]]) {
    if (Math.abs(d) < 1e-9) { if (v < -4 || v > m + 4) return; continue; }
    const a = (-4 - v) / d, b = (m + 4 - v) / d;
    t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
  }
  if (t0 >= t1) return;
  const e = t0 + (t1 - t0) * q;
  g.beginPath(); g.moveTo(x + dx * t0, y + dy * t0); g.lineTo(x + dx * e, y + dy * e); g.stroke();
}

export function drawInk(g, s, st, q = 1) { // 描边
  if (!st.a || q <= 0) return;
  setPen(g, st); g.lineCap = 'round';
  const on = shown.objects[s.on];
  if (s.shape === 'circle') circle(g, on, q);
  else if (s.shape === 'arc') { const [from, sweep] = sweepOf(s); arc(g, on, from, sweep * q); }
  else {
    const [A, B] = s.ends.map((id) => shown.objects[id]), x = sx(A.x, A.y), y = sy(A.x, A.y);
    g.beginPath(); g.moveTo(x, y); g.lineTo(mix(x, sx(B.x, B.y), q), mix(y, sy(B.x, B.y), q)); g.stroke();
  }
  g.lineCap = 'butt';
}

export function drawDot(g, ob, st, q = 1) {
  if (!st.a || q <= 0) return;
  g.globalAlpha = st.a * q;
  g.beginPath(); g.arc(sx(ob.x, ob.y), sy(ob.x, ob.y), st.w * (0.5 + 0.5 * q), 0, TAU);
  g.fillStyle = rgb(st.c); g.fill();
  g.strokeStyle = rgb(theme.paper); g.lineWidth = 1.5; g.stroke();
}

export function drawText(g, t, c, a) { // 名字，外面勾一圈纸色，压在线上也看得清
  if (a <= 0) return;
  g.globalAlpha = a;
  g.strokeStyle = rgb(theme.paper); g.lineWidth = 4; g.strokeText(t.name, t.x, t.y);
  g.fillStyle = rgb(c); g.fillText(t.name, t.x, t.y);
}
