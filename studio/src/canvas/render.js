/* 画出“第 at 步、画到 progress”这一帧。
 *
 * 一步开始时把不变的东西画好放着（paintBack），之后每一帧只画在变的（paintLive）。
 * 放完以后全部按固定次序重画一遍（paintAll），所以走完动画和直接跳到这一步，画面一模一样。
 * 播放时每一帧都会走到这里，不要读布局尺寸。 */
import { $ } from '../dom.js';
import { shown, frames, at, progress, playing, picked, deep, aux, hand, quiet } from '../state.js';
import { FADE, LEAVE } from '../timeline.js';
import { mix, ease, finished } from './geometry.js';
import { size, cam, moved, eye, look, refit, fit, fitPart, glide, sizeUp } from './camera.js';
import { INK, theme, rgb, blend, states, curveStyle, inkStyle, dotStyle, passingStyle, between } from './appearance.js';
import { CURVE, CURVE_LIVE, FINAL, TOP, TOP_LIVE, wipe, resize } from './layers.js';
import { drawCurve, drawInk, drawCompass, drawDot, drawText } from './draw.js';
import { labels } from './labels.js';
import { inked, overlay } from './underlay.js';
import { paintHand } from '../hand/paint.js';

const PULL = 420;                                  // 成图先用这么多毫秒收掉辅助线，再拉近
export let fresh = false;                          // 画布上的东西还算不算数
let wasStill = true, wasClose = false;             // 上一次画的时候停着没有、拉近没有
export function stale() { fresh = false; }

export function render() {
  if (!cam) sizeUp();                              // 要重新取景，先看清现在多大：换了稿子，画面的高矮可能刚变过
  if (!size.W || !size.H) return;
  if (!frames.length) {
    if (!fresh) { resize(); wipe(CURVE, CURVE_LIVE, TOP, TOP_LIVE); fresh = true; }
    return;
  }
  const f = frames[at], ms = progress * f.dur, still = progress >= 1 || ms >= f.draw;
  const close = still && f.final && !moved && !aux; // 成图拉近到图案本身，别的步骤要给辅助线留位置
  if (wasClose !== close) refit();
  if (!cam) { fit(close, hand ? [] : inked()); wasClose = close; fresh = false; }
  if (hand) glide();
  if (!fresh || still !== wasStill) {
    look(); resize(); overlay(); wipe(FINAL);
    if (f.final) paintFinal();
    if (still) paintAll(); else paintBack();
    fresh = true; wasStill = still;
  }
  if (f.final && !still && !moved && ms > PULL) {  // 先收掉辅助线，再拉近
    fitPart(ease((ms - PULL) / (f.draw - PULL)), inked(), () => { wipe(FINAL); paintFinal(); overlay(); });
  }
  FINAL.canvas.style.opacity = f.final ? 1 : 0;   // 和上一步描好的轮廓一模一样，直接换上，看不出来
  if (!still) paintLive(ms);
  else if (playing && at < frames.length - 1 && !memo.has(at + 1)) prepared(at + 1); // 歇着的时候把下一步算好
  paintHand();
}

/* 每一步的状态和名字位置。镜头和开关不变时，算过的步不再算 */
const memo = new Map();
let memoKey = '', memoOf = null;
function prepared(i) {
  const key = [cam.x, cam.y, cam.k, size.W, size.H, $('dots').ariaPressed, $('lab').ariaPressed, theme.ink, aux, hand, quiet].join();
  if (key !== memoKey || memoOf !== frames) { memo.clear(); memoKey = key; memoOf = frames; }
  if (!memo.has(i)) {
    const st = states(i);
    if (memo.size > 3) memo.delete(memo.keys().next().value);
    memo.set(i, { st, names: i < 0 ? new Map() : labels(st, i) });
  }
  return memo.get(i);
}
function preparedPicked() { // 点选了东西时另算，不记
  const st = states(at, picked);
  return { st, names: labels(st, at) };
}

function compass(i) { // 这一步如果是画一个圆，返回这个圆：画圆时要露出圆规的两脚
  const [s, more] = (!quiet && frames[i]?.steps) || [];
  return s?.op === 'circle' && !more && (deep || !s.inner) ? shown.objects[s.made[0]] : null;
}

function paintAll() { // 不在动：按固定次序全部画好
  const n = shown.objects.length, { st, names } = picked ? preparedPicked() : prepared(at);
  wipe(CURVE, CURVE_LIVE, TOP, TOP_LIVE);
  for (const ob of shown.objects) if (st[ob.id] && ob.type !== 'point') drawCurve(CURVE, ob, curveStyle(st[ob.id]));
  shown.strokes.forEach((s, k) => { if (st[n + k]) drawInk(TOP, s, inkStyle(st[n + k])); });
  if (!picked && compass(at)) drawCompass(TOP, compass(at), 1);
  for (const ob of shown.objects) if (st[ob.id] && ob.type === 'point') drawDot(TOP, ob, dotStyle(st[ob.id], ob));
  names.forEach((t) => drawText(TOP, t, t.c, t.a));
  plan = null;
}

let plan = null;                                   // 这一步里在变的东西
const same = (a, b) => a && b && a.x === b.x && a.y === b.y && a.a === b.a && a.c === b.c;
function paintBack() { // 要动了：画好不变的，挑出在变的
  const n = shown.objects.length, { st: a, names: before } = prepared(at - 1), { st: b, names: after } = prepared(at);
  const when = new Map();                          // 新画的东西在哪一小段里画
  for (const x of frames[at].parts) {
    x.made.forEach((id) => when.set(id, x));
    if (x.stroke >= 0) when.set(n + x.stroke, x);
  }
  wipe(CURVE, CURVE_LIVE, TOP, TOP_LIVE);
  const was = compass(at - 1), now = compass(at);
  plan = { curves: [], inks: [], dots: [], names: [], was, now, pen: now && when.get(now.id) };
  const sort = (i, thing, list, style, g, put) => {
    if (!a[i] && !b[i]) return;
    if (a[i] === b[i]) return put(g, thing, style(b[i], thing));
    const x = a[i] ? null : when.get(i);           // 新画的有自己的时段，其余只是明暗变化
    list.push({ thing, x, from: style(a[i], thing), to: style(b[i], thing) });
  };
  for (const id of frames[at].passing) {           // 库函数里面的：停下来以后不显示，只在动画里画一遍
    const thing = shown.objects[id];
    if (thing.x !== undefined && thing.type !== 'point') plan.curves.push({ thing, x: when.get(id), passing: true, to: passingStyle() });
  }
  for (const ob of shown.objects) if (ob.type !== 'point') sort(ob.id, ob, plan.curves, curveStyle, CURVE, drawCurve);
  shown.strokes.forEach((s, k) => sort(n + k, s, plan.inks, inkStyle, TOP, drawInk));
  for (const ob of shown.objects) if (ob.type === 'point') sort(ob.id, ob, plan.dots, dotStyle, TOP, drawDot);
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const s = before.get(id), t = after.get(id);
    if (same(s, t)) drawText(TOP, t, t.c, t.a); else plan.names.push({ s, t, x: a[id] ? null : when.get(id) });
  }
}
function paintLive(ms) {
  const e = ease(ms / FADE), part = (x) => ease((ms - x.from) / (x.to - x.from));
  const left = 1 - ease((ms - frames[at].leave) / LEAVE); // 画一遍就消失的还剩几成
  const each = (list, g, put) => {
    for (const { thing, x, passing, from, to } of list) {
      if (x) put(g, thing, passing ? { ...to, a: to.a * left } : to, part(x)); else put(g, thing, between(from, to, e));
    }
  };
  wipe(CURVE_LIVE, TOP_LIVE);
  each(plan.curves, CURVE_LIVE, drawCurve); each(plan.inks, TOP_LIVE, drawInk);
  if (plan.was) drawCompass(TOP_LIVE, plan.was, 1 - e);
  if (plan.pen) drawCompass(TOP_LIVE, plan.now, ease(ms / 160), part(plan.pen));
  each(plan.dots, TOP_LIVE, drawDot);
  for (const { s, t, x } of plan.names) {          // s、t：这个名字上一步和这一步的样子
    if (x && t) drawText(TOP_LIVE, t, t.c, t.a * ease((ms - mix(x.from, x.to, 0.6)) / 160)); // 东西快画完时名字才出来
    else if (s && t && s.x === t.x && s.y === t.y) drawText(TOP_LIVE, t, blend(s.c, t.c, e), mix(s.a, t.a, e));
    else {
      if (s) drawText(TOP_LIVE, s, s.c, s.a * (1 - e));
      if (t) drawText(TOP_LIVE, t, t.c, t.a * e);
    }
  }
}

function paintFinal() { // 成图就是线稿，粗细和描好的轮廓一样
  const g = FINAL, { c, w } = inkStyle(INK);
  g.save();
  g.transform(eye.ax, eye.ay, -eye.ay, eye.ax, eye.x, eye.y);
  g.strokeStyle = rgb(c); g.lineWidth = w / eye.s; g.lineCap = 'round';
  g.stroke(new Path2D(finished().d));
  g.restore();
}
