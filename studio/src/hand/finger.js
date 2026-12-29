/* 动手画时的手指。问的是图上的东西时，按下去，旁边最近的、能选的就吸住；滑一下能换；松手才算。从空地方按下去照旧是拖动画面。
 *   两个东西挨得太近，手指分不清是哪个：先放大，请用户再点一次，点完自己退回来
 *   描边时顺着线滑，滑过的几段一起描，拐到别的线上也接着算，见 trace.js。两头分不清停在哪个交点，也放大了再问
 *   第二根手指放上来就是缩放，前面按着的不算 */
import { $, fig } from '../dom.js';
import { now, setQuiet, quiet } from '../state.js';
import { draw, again } from '../player.js';
import { size, eye, sx, sy, peek, canPeek } from '../canvas/camera.js';
import { pieces, gap, closest, markOf, pieceMark } from './aim.js';
import { start, step, off, onto, traced, unsure } from './trace.js';
import { act, asked, facts, answer, later, miss } from './hand.js';

const FAR = 40, THIN = 26;                         // 手指离点、离线多少像素以内能吸住。鼠标准得多，减半还多
const BLUR = 400;                                  // 手指大概偏 8 像素。两个的距离平方差不到这么多，就都有可能是要点的。按这个算，一千下大约点错一下
const HOLD = 140, SURE = 500;                      // 按住多少毫秒出放大镜；看着放大镜按了多久才松手，就是看清楚了
const SLIP = 10;                                   // 动了多少像素算滑。手指按着总会抖一点；放大镜出来以后是在细调，动一点也算
const REST = 300;                                  // 滑到头停了多少毫秒才松手，就是看清楚了，那一头不用再问

export let held = null;                            // 按着的手指：x、y 现在在哪，x0、y0 从哪按下，t0 什么时候，lens 放大镜出来没有，slid 滑过没有，path 描边滑过的，rest 停在哪里、从什么时候起
export let aim = null;                             // 现在吸住的：{ it 是哪个点、线或一句, x, y 在屏幕上哪里, rival 分不清的另一个, run 描边滑过的几段 }

/* ── 手指下面是什么 ── */
function toPaper(x, y) { // 屏幕上的位置换成以 PQ 为 1 的
  const u = x - eye.x, v = y - eye.y, n = eye.s ** 2;
  return { x: (u * eye.ax + v * eye.ay) / n, y: (u * eye.ay - v * eye.ax) / n };
}
const place = (p) => ({ x: sx(p.x, p.y), y: sy(p.x, p.y) });
function nearest(list, far, blur, last = () => false) { // 最近的那个。另一个也说得过去，就记在 rival 上。last：不太会是要点的，让着别的
  const all = list.filter((t) => t.d < far + 12).map((t) => ({ ...t, cost: t.d ** 2 + (last(t) ? blur * 0.75 : 0) })).sort((u, v) => u.cost - v.cost);
  const a = all.find((t) => t.d < far), b = all.find((t) => t !== a);
  return a && b && b.cost - a.cost < blur ? { ...a, rival: b } : a ?? null;
}
function find(x, y, finger) {
  if (!asked?.tap) return null;
  const { tap } = asked, h = facts(), { s } = h, p = toPaper(x, y), [far, thin, blur] = finger ? [FAR, THIN, BLUR] : [FAR * 0.4, THIN * 0.4, BLUR / 20];
  const touch = (it, at, more) => { const q = place(at); return { it, ...q, d: Math.hypot(q.x - x, q.y - y), ...more }; };
  if (tap === 'unit') return nearest(h.units.map((u) => nearest((h.chosen.has(u) ? act().spread(h, u) : u.marks).map((m) => touch(u, closest(m, p))), thin, 0)).filter(Boolean), thin, 0); // 点搬过去的那一笔也算
  if (tap === 'piece') return nearest(s.curves.flatMap((c) => pieces(s, c).map((q, i) => touch(c, closest(pieceMark(q), p), { run: [{ c, chosen: new Set([i]) }] }))), thin, blur, (t) => act().erases(facts(t.run))); // 多半是要接着描，不是要擦掉描好的
  if (tap === 'line') return nearest(s.curves.filter((c) => c.type === 'line').map((c) => touch(c, closest(markOf(c), p))), thin, blur);
  return nearest((asked.look ?? [...(tap === 'point' ? s.points : []), ...s.crosses]).map((q) => touch(q, q)), far, blur);
}

/* ── 按下、滑、松开 ── */
const at = (e) => { const r = fig.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
let lens = 0;
export function press(e) { // 吸住了返回 true；空地方返回 false，照旧拖动画面
  const { x, y } = at(e), finger = e.pointerType !== 'mouse';
  aim = find(x, y, finger);
  if (!aim) return false;
  held = { x, y, x0: x, y0: y, t0: performance.now(), finger, lens: false, slid: false, path: aim.run && start(facts().s, toPaper(x, y), eye.s), rest: { x, y, t: 0 } };
  clearTimeout(lens);
  if (finger) lens = setTimeout(() => { if (held) { held.lens = true; again(); } }, HOLD);
  $('fig').parentNode.classList.add('aiming');
  if (!quiet) { setQuiet(true); draw(); } else again();
  return true;
}
export function slide(e) {
  Object.assign(held, at(e));
  const { x, y, x0, y0, finger, path } = held;
  if (!held.slid && Math.hypot(x - x0, y - y0) <= (held.lens ? 3 : finger ? SLIP : SLIP * 0.4)) return;
  held.slid = true; if (finger) held.lens = true;
  if (Math.hypot(x - held.rest.x, y - held.rest.y) > 4) held.rest = { x, y, t: performance.now() };
  if (path) step(path, facts().s, toPaper(x, y), eye.s);
  aim = under(held); again();
}
function under({ x, y, finger, slid, path }) { // 手指下面是什么。描边滑过的，是一路上的几段；滑到空地方就没有
  if (!slid || !path) return find(x, y, finger);
  const c = onto(path)?.c, p = toPaper(x, y), run = traced(path, facts().s, eye.s, blurOf(finger));
  return run.length && off(c, p) * eye.s < FAR ? { it: c, ...place(closest(markOf(c), p)), run } : null;
}
const blurOf = (finger) => (finger ? undefined : 2); // 起落的地方大概偏多少像素，手指用 trace.js 里的
export function lookAgain() { aim = held && under(held); } // 验算完了，图上的点和线换成了新的
export function release() {
  const got = aim, { slid, t0, path, finger, rest } = held, mine = act(), px = eye.s, still = performance.now() - rest.t > REST;
  const whole = () => unsure(path, facts().s, px, blurOf(finger), still) ?? traced(path, facts().s, px, blurOf(finger));
  letGo();
  if (!got) return miss('松手的地方没有东西，这一下不算');
  if (got.rival && !slid && performance.now() - t0 < SURE && canPeek()) return closer(got);
  if (now) return answer(slid && path ? whole() : got.run ?? got.it);
  const p = toPaper(got.x, got.y);
  later(() => { // 上一笔还没验算完：记住点在哪、滑过哪里，算完再看是什么
    if (act() !== mine) return;
    const q = place(p), t = slid && path ? { run: whole() } : find(q.x, q.y, false);
    if (t && t.run?.length !== 0) answer(t.run ?? t.it);
  });
}
function closer({ x, y, rival, run }) { // 分不清是哪个：放大到分得开，再点一次
  const apart = run?.[0].c === rival.it ? 1 / 3 : Math.hypot(x - rival.x, y - rival.y) / 50; // 同一条线上挨着的两段，放大三倍；别的放到隔开 50 像素
  peek({ x: (x + rival.x) / 2, y: (y + rival.y) / 2 }, Math.max(1 / 8, Math.min(1 / 2.2, apart)));
  miss('这里挨得太近，放大了，再点一次'); draw();
}
export function closeUp(list) { // 只能从这几个交点里挑：凑近到隔开 50 像素左右，又都还在画面里
  const all = list.map(place), [[x0, x1], [y0, y1]] = ['x', 'y'].map((k) => all.map((q) => q[k])).map((v) => [Math.min(...v), Math.max(...v)]);
  const apart = Math.min(...all.flatMap((a, i) => all.slice(0, i).map((b) => Math.hypot(a.x - b.x, a.y - b.y)))), wide = Math.max((x1 - x0) / Math.max(60, size.W - 120), (y1 - y0) / Math.max(60, size.H - 120));
  peek({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, Math.max(1 / 8, wide, Math.min(1 / 2.2, apart / 50))); draw();
}
export function letGo() { // 松开了，或者又放上来一根手指
  clearTimeout(lens);
  held = aim = null;
  $('fig').parentNode.classList.remove('aiming');
  again();
}
export function hover(e) { // 鼠标移过去，先看看点下去会怎样
  if (held) return;
  const { x, y } = at(e), next = find(x, y, false);
  fig.style.cursor = next ? 'pointer' : '';
  if (next || aim) { aim = next; again(); }
}
export function leave() { if (aim && !held) { aim = null; again(); } }

const WHY = { // 点在空地方：说清楚能点哪里
  point: '这里没有点。点有名字的点，或线交叉的地方',
  cross: '这里没有交叉，点两条线交叉的地方',
  line: '点在直线上', piece: '点在画好的线或圆上', unit: '点在描好的线上',
};
export function tapNothing(e) {
  if (!asked) return miss('先点下面一个动作');
  if (!asked.tap) return miss('这一步在下面选');
  const { x, y } = at(e), p = toPaper(x, y), { s } = facts(), old = asked.tap === 'cross' && s.points.find((q) => gap(p, q) * eye.s < THIN);
  const bare = asked.tap === 'piece' && s.curves.some((c) => c.type === 'line' && off(c, p) * eye.s < THIN); // 点在直线上最靠外的交点以外
  miss(asked.look ? '点画了圈的那几个' : old ? `这里已经是点 ${old.name} 了` : bare ? '直线这一头没有交点，不知道描到哪里为止' : WHY[asked.tap]);
}
