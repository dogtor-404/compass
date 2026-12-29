/* 动手画时盖在最上面的一层：能点的小圈、答过的、松手会画成什么样，还有手指上方的放大镜。
 * 蓝的是能点的，红的是正在点的。 */
import { $ } from '../dom.js';
import { shown, hand, at, progress } from '../state.js';
import { size, eye, sx, sy, across } from '../canvas/camera.js';
import { theme, rgb } from '../canvas/appearance.js';
import { CURVE, CURVE_LIVE, TOP, TOP_LIVE, HAND, wipe } from '../canvas/layers.js';
import { TAU, pieces, markOf, pieceMark } from './aim.js';
import { act, asked, hot, beckon, facts } from './hand.js';
import { held, aim } from './finger.js';

let painted = false;
export function paintHand() {
  if (!hand && !painted) return;
  wipe(HAND);
  painted = hand;
  if (hand && asked) { const h = facts(); paintTargets(asked.tap, h); paintDoing(h); }
  paintLens(); paintBeckon();
}

/* ── 画笔 ── */
function trace(m) { // 把一个形状描成路径，见 acts.js 的 preview
  const g = HAND;
  g.beginPath();
  if (m.shape === 'segment') { g.moveTo(sx(m.a.x, m.a.y), sy(m.a.x, m.a.y)); g.lineTo(sx(m.b.x, m.b.y), sy(m.b.x, m.b.y)); return; }
  if (m.shape === 'line') { for (const t of across(m)) { const p = [m.x + t * m.dx, m.y + t * m.dy]; g.lineTo(sx(...p), sy(...p)); } return; }
  const from = eye.turn - (m.from ?? 0), sweep = m.sweep ?? TAU;
  g.arc(sx(m.x, m.y), sy(m.x, m.y), m.r * eye.s, from, from - sweep, true);
  if (sweep >= TAU) g.closePath();
}
function stroke(m, c, w, a, dash = []) {
  trace(m);
  HAND.strokeStyle = rgb(c); HAND.lineWidth = w; HAND.globalAlpha = a; HAND.lineCap = dash.length ? 'butt' : 'round'; HAND.setLineDash(dash);
  HAND.stroke(); HAND.setLineDash([]);
}
function ring(x, y, r, c, w, a, fill) {
  HAND.beginPath(); HAND.arc(x, y, r, 0, TAU); HAND.globalAlpha = a;
  if (fill) { HAND.fillStyle = rgb(fill); HAND.fill(); }
  if (w) { HAND.strokeStyle = rgb(c); HAND.lineWidth = w; HAND.stroke(); }
}
const spot = (p) => [sx(p.x, p.y), sy(p.x, p.y)];

/* ── 能点的 ── 交点都画成小圈，旁边挤就画小一点，点了会先放大，见 finger.js 的 closer。圈都画不下的只画小点 */
const ROOM = 17, SMALL = 9, DOT = 7;               // 隔开这么多像素的画成大圈、小圈；小点挤到这么近就省掉几个
let memo = {};
function spots(s) { // [{ p, x, y, tight 挤不挤, packed 圈都画不下 }]，镜头不动就不用重新摆
  const key = [eye.x, eye.y, eye.s, size.W, size.H].join();
  if (memo.s !== s || memo.key !== key) memo = { s, key, list: lay(s) };
  return memo.list;
}
function lay({ points, crosses }) {
  const cells = new Map(), key = (i, j) => i * 4096 + j, cell = (v) => Math.floor(v / ROOM) + 9;
  const list = [...points, ...crosses].map((p) => ({ p, x: sx(p.x, p.y), y: sy(p.x, p.y) })).filter((q) => q.x > -9 && q.y > -9 && q.x < size.W + 9 && q.y < size.H + 9);
  for (const q of list) { const k = key(cell(q.x), cell(q.y)); if (cells.has(k)) cells.get(k).push(q); else cells.set(k, [q]); }
  const close = (q, far, ok) => { // 旁边 far 像素以内有没有别的
    for (let i = cell(q.x) - 1; i <= cell(q.x) + 1; i++) for (let j = cell(q.y) - 1; j <= cell(q.y) + 1; j++) if (cells.get(key(i, j))?.some((o) => o !== q && ok(o) && Math.hypot(o.x - q.x, o.y - q.y) < far)) return true;
    return false;
  };
  for (const q of list) { q.tight = close(q, ROOM, () => true); q.packed = q.tight && close(q, SMALL, () => true); }
  return list.filter((q) => { q.kept = q.p.name || !q.tight || !close(q, DOT, (o) => o.kept || o.p.name); return q.kept; });
}
const coming = (p) => { // 正在画的这一笔带出来的，画完才露面
  if (progress >= 1) return false;
  const now = (o) => shown.born[o.id] === at;
  return p.name ? now(p) : p.pairs.every(({ a, b }) => now(a) || now(b));
};
function paintTargets(tap, { s }) { // tap：图上能点什么，见 acts.js 的 ask
  if (tap === 'line') for (const c of s.curves) if (c.type === 'line') stroke(markOf(c), theme.pencil, 13, 0.16);
  if (tap !== 'point' && tap !== 'piece') return;
  const big = tap === 'piece' ? 3 : 4.5;           // 描边点的是线，小圈只说明从哪里断开，都画小的
  if (asked.look) return asked.look.forEach((p) => ring(...spot(p), 9.5, theme.pencil, 1.7, 1));
  for (const { p, x, y, tight, packed } of spots(s)) {
    if (coming(p)) continue;
    if (p.name) { if (tap === 'point') ring(x, y, tight ? 5.5 : 9.5, theme.pencil, 1.7, 0.75); } else if (packed) ring(x, y, 1.9, null, 0, 1, theme.pencil); else ring(x, y, tight ? 3 : big, theme.pencil, 1.6, 1, theme.paper);
  }
}
export const rings = () => spots(facts().s).filter(({ p, packed }) => !p.name && !packed); // 名字要让开的小圈，见 labels.js

/* ── 正在点的 ── */
function paintDoing(h) {
  const more = aim ? (aim.run ?? (aim.it.marks ? [] : aim.it)) : hot?.it ?? [], next = facts(more); // 手指下面的、按着的按钮，先算上
  if (h.chosen) for (const u of h.chosen) for (const m of u.marks) stroke(m, theme.green, 11, 0.24);
  for (const m of act().preview(next)) {
    if (m.shape === 'dot') ring(...spot(m), 5, theme.red, 2, 1, theme.paper);
    else stroke(m, theme.red, h.chosen ? 3 : 2, 0.9, h.chosen ? [] : [7, 5]);
  }
  for (const x of next.said) if (x.type === 'line') stroke(markOf(x), theme.red, 2.6, 0.9); else if (x.x !== undefined) ring(...spot(x), 5.5, theme.paper, 1.5, 1, theme.red);
  if (!aim) return;
  if (aim.run) return paintRun(h.s, aim.run, act().erases(next));
  if (aim.it.marks) for (const m of h.chosen.has(aim.it) ? act().spread(h, aim.it) : aim.it.marks) stroke(m, theme.red, 12, 0.3);
  else if (aim.it.type !== 'line') ring(aim.x, aim.y, 15, theme.red, 2.6, 1);
}
function paintRun(s, run, erases) { // 手指滑过的几段。已经描好的，松手就擦掉
  for (const { c, chosen } of run) for (const i of chosen) {
    const m = pieceMark(pieces(s, c)[i]);
    if (erases) { stroke(m, theme.paper, 6, 1); stroke(m, theme.red, 2, 1, [3, 6]); } else stroke(m, theme.red, 6, 0.9);
  }
}

/* ── 放大镜 ── 手指会挡住要点的地方，所以在上方再画一份大的，正中间就是吸住的那个 */
const R = 58, ZOOM = 2.1;
function paintLens() {
  const c = $('lens'), on = !!held?.lens;
  c.hidden = !on;
  if (!on) return;
  const d = Math.min(3, devicePixelRatio || 1), n = Math.round(2 * R * d), g = c.getContext('2d'), mid = aim ?? held;
  if (c.width !== n) c.width = c.height = n;
  let { x, y } = held;
  y -= R + 42;
  if (y < R - 56) { y = held.y; x += (x < size.W / 2 ? 1 : -1) * (R + 46); } // 上面放不下就放旁边
  x = Math.max(R + 6, Math.min(size.W - R - 6, x));
  c.style.transform = `translate(${x - R}px,${y - R}px)`;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = rgb(theme.paper); g.fillRect(0, 0, n, n);
  g.setTransform(ZOOM, 0, 0, ZOOM, n / 2 - mid.x * d * ZOOM, n / 2 - mid.y * d * ZOOM);
  for (const layer of [CURVE, CURVE_LIVE, TOP, TOP_LIVE, HAND]) g.drawImage(layer.canvas, 0, 0);
}

function paintBeckon() { // 教程里接下来该点的地方，一圈圈往外闪，动画在 CSS 里
  const p = hand && !held && progress >= 1 ? beckon : null, el = $('beckon');
  el.hidden = !p;
  if (p) el.style.transform = `translate(${sx(p.x, p.y)}px,${sy(p.x, p.y)}px)`;
}
