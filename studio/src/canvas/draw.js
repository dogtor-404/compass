/* 一笔一笔怎么画：直线、圆、描边、点和名字。g 是画在哪一层，st 是样子，q 是画出几成。 */
import { shown, hand } from '../state.js';
import { TAU, mix, sweepOf, reach } from './geometry.js';
import { eye, sx, sy, across } from './camera.js';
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
function line(g, ob, q) { // 尺子从一头推到另一头。动手画的时候一直画到画面外，和哪些线交叉才看得见
  const [t0, t1] = hand ? across(ob) : reach(ob), to = mix(t0, t1, q), at = (t) => [ob.x + t * ob.dx, ob.y + t * ob.dy];
  g.beginPath(); g.moveTo(sx(...at(t0)), sy(...at(t0))); g.lineTo(sx(...at(to)), sy(...at(to))); g.stroke();
}

export function drawCompass(g, c, a, q = 1) { // 圆规张着的两脚：从圆心到笔尖，跟着笔转。半径从别处量来时，把量的那一段也画出来
  if (a <= 0) return;
  const turn = penAngle(c) + TAU * q, seg = (x0, y0, x1, y1) => { g.beginPath(); g.moveTo(sx(x0, y0), sy(x0, y0)); g.lineTo(sx(x1, y1), sy(x1, y1)); g.stroke(); };
  setPen(g, { c: theme.red, w: 2.2, a });
  seg(c.x, c.y, c.x + c.r * Math.cos(turn), c.y + c.r * Math.sin(turn));
  if (c.from.length === 3) { const [, A, B] = c.from.map((id) => shown.objects[id]); seg(A.x, A.y, B.x, B.y); }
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
  if (q <= 0) return;
  const x = sx(ob.x, ob.y), y = sy(ob.x, ob.y);
  if (st.tick) { // 刻度：垂直于它所在的线
    const l = shown.objects[shown.tick[ob.id]], n = Math.hypot(l.dx, l.dy), u = (l.dx * eye.ay - l.dy * eye.ax) / n / eye.s, v = -(l.dx * eye.ax + l.dy * eye.ay) / n / eye.s;
    setPen(g, { c: st.c, w: 1.2, a: st.tick * q });
    g.beginPath(); g.moveTo(x - 5 * u, y - 5 * v); g.lineTo(x + 5 * u, y + 5 * v); g.stroke();
  }
  if (!st.a) return;
  g.globalAlpha = st.a * q;
  g.beginPath(); g.arc(x, y, st.w * (0.5 + 0.5 * q), 0, TAU);
  g.fillStyle = rgb(st.c); g.fill();
  g.strokeStyle = rgb(theme.paper); g.lineWidth = 1.5; g.stroke();
}

export function drawText(g, t, c, a) { // 名字，外面勾一圈纸色，压在线上也看得清
  if (a <= 0) return;
  g.globalAlpha = a;
  g.strokeStyle = rgb(theme.paper); g.lineWidth = 4; g.strokeText(t.name, t.x, t.y);
  g.fillStyle = rgb(c); g.fillText(t.name, t.x, t.y);
}
