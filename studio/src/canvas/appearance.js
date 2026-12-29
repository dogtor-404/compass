/* 每样东西该是什么样子：先定状态（不显示、画过了、正在用……），再由状态定颜色、粗细和明暗。
 * 照盖工《古法画图》里的演示来：画过的线和圆一直留着，又细又淡；点只在用到的那一步冒出来，
 * 量出来的等分点留个小刻度；轮廓一描出来就是最粗最深的。 */
import { $ } from '../dom.js';
import { shown, frames, deep, aux, hand, quiet } from '../state.js';
import { mix } from './geometry.js';

export const theme = {};                           // CSS 里的颜色分深浅两套，这里存换算好的具体数值
export function readTheme() {
  const el = document.createElement('i');
  $('pic').append(el);
  for (const k of ['ink', 'paper', 'pencil', 'red', 'green']) {
    el.style.color = `var(--${k})`;
    theme[k] = getComputedStyle(el).color.match(/[\d.]+/g).map(Number).slice(0, 3);
  }
  el.style.fontFamily = 'var(--mono)';
  theme.font = `650 15px ${getComputedStyle(el).fontFamily}`;
  el.remove();
}
export const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
export const blend = (a, b, t) => a.map((x, i) => Math.round(mix(x, b[i], t)));

/* 状态。0 是不显示；REST 是画过了、这一步没用到的，TICK 是只剩刻度的点；
 * KIN 是点选的东西的依据，SEL 是点选的东西，INK 是描好的轮廓 */
export const REST = 1, TICK = 2, USE = 3, NOW = 4, KIN = 5, SEL = 6, INK = 7;

/* 第 i 步时每样东西是什么状态。前 n 个是点线圆，后面是描边 */
export function states(i, picked) {
  const n = shown.objects.length, out = new Uint8Array(n + shown.strokes.length), f = frames[i];
  if (!f) return out;
  const kin = new Set(picked && kinOf(picked));
  const points = hand || $('dots').ariaPressed === 'true' || !shown.strokes.length; // 没有描边的稿子，作图本身就是成品，点也留着。动手画时要点它们
  for (const ob of shown.objects) {
    const id = ob.id, born = shown.born[id];
    if (ob.x === undefined) continue;
    if (picked?.id === id) out[id] = SEL;
    else if (kin.has(id)) out[id] = KIN;
    else if (f.final && aux && shown.whole.has(id)) out[id] = ob.type !== 'point' ? REST : shown.tick[id] !== undefined ? TICK : 0;
    // 库函数里面的线画一遍就消失（见 render.js），展开时才留在那一行里。对称、旋转搬来的只看描边，也是展开时才看怎么作的
    else if (f.final || born > i || !(shown.own.has(id) || (deep && frames[born].line === f.line))) continue;
    else if (f.made.has(id) && !quiet) out[id] = NOW;
    else if (f.uses.has(id) && !quiet) out[id] = USE;
    else if (ob.type !== 'point' || points) out[id] = REST;
    else if (shown.tick[id] !== undefined) out[id] = TICK;
  }
  shown.strokes.forEach((s, k) => {
    if (picked?.k === k) out[n + k] = SEL;
    else if (!f.final && shown.strokeAt[k] <= i) out[n + k] = shown.strokeAt[k] === i && i < frames.length - 1 && !quiet ? NOW : INK;
  }); // 成图那一帧由 render.js 的 paintFinal 画
  return out;
}
function kinOf(thing) { // 点选的东西由什么作出来
  if (thing.k === undefined) return shown.objects[thing.id].from;
  const s = shown.strokes[thing.k];
  return [s.on, ...s.ends, shown.objects[s.on].from[0]];
}

/* 样子：c 颜色，w 粗细（点是半径），a 明暗 */
const fresh = (st) => st === NOW || st === SEL;
export const curveStyle = (st) => (st === REST ? { c: theme.pencil, ...(shown.strokes.length && !hand ? { w: 1, a: aux ? shown.light : 0.42 } : { w: 1.2, a: 0.7 }) }
  : { c: fresh(st) ? theme.red : theme.pencil, w: { [USE]: 1.8, [NOW]: 2.2, [KIN]: 2.6, [SEL]: 4 }[st], a: st ? 1 : 0 });
export const inkStyle = (st) => ({ c: st === INK ? theme.ink : theme.red, w: st === SEL ? 4 : 3.4, a: st ? 1 : 0 });
export function dotStyle(st, ob) { // tick：刻度的明暗。刚量出来的一排点只显示刻度，不然挤成一团
  const tick = shown.tick[ob.id] === undefined || !st ? 0 : st === NOW ? 1 : 0.6;
  const a = !st || st === TICK || (st === NOW && tick) ? 0 : st === REST ? 0.6 : 1;
  return { c: fresh(st) ? theme.red : st === TICK ? theme.pencil : theme.ink, w: st === REST ? 3 : 5, a, tick };
}
export const passingStyle = () => ({ c: theme.pencil, w: 1.2, a: 0.6 }); // 库函数里面画一遍就消失的线
export const between = (a, b, t) => ({ // 两种样子之间。有一头不显示时，颜色和粗细跟着显示的那头
  c: blend(a.a ? a.c : b.c, b.a ? b.c : a.c, t),
  w: mix(a.a ? a.w : b.w, b.a ? b.w : a.w, t),
  a: mix(a.a, b.a, t),
  tick: mix(a.tick || 0, b.tick || 0, t),
});
