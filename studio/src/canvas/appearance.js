/* 每样东西该是什么样子：先定状态（没出现、用完了、正在用……），再由状态定颜色、粗细和明暗。 */
import { $ } from '../dom.js';
import { shown, frames } from '../state.js';
import { mix } from './geometry.js';

export const theme = {};                           // CSS 里的颜色分深浅两套，这里存换算好的具体数值
export function readTheme() {
  const el = document.createElement('i');
  $('pic').append(el);
  for (const k of ['ink', 'paper', 'pencil', 'red']) {
    el.style.color = `var(--${k})`;
    theme[k] = getComputedStyle(el).color.match(/[\d.]+/g).map(Number).slice(0, 3);
  }
  el.style.fontFamily = 'var(--mono)';
  theme.font = `650 15px ${getComputedStyle(el).fontFamily}`;
  el.remove();
}
export const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
export const blend = (a, b, t) => a.map((x, i) => Math.round(mix(x, b[i], t)));

/* 状态。0 是不显示；KIN 是点选的东西的依据，SEL 是点选的东西，INK 是描好的轮廓 */
export const DONE = 1, WAIT = 2, USE = 3, NOW = 4, KIN = 5, SEL = 6, INK = 7;

/* 第 i 步时每样东西是什么状态。前 n 个是点线圆，后面是描边 */
export function states(i, picked) {
  const n = shown.objects.length, out = new Uint8Array(n + shown.strokes.length), f = frames[i];
  if (!f) return out;
  const aux = $('aux').value !== 'none' && !f.final, kin = new Set(picked && kinOf(picked));
  for (const ob of shown.objects) {
    const id = ob.id, born = shown.born[id];
    if (ob.x === undefined) continue;
    if (picked?.id === id) out[id] = SEL;
    else if (kin.has(id)) out[id] = KIN;
    // 库函数内部的线只在那一行显示，用完就收走。对称、旋转搬来的只看描边，展开时才看怎么作的
    else if (f.final || born > i || !(shown.own.has(id) || (frames[born].line === f.line && !f.copy))) continue;
    else if (f.made.has(id)) out[id] = NOW;
    else if (f.uses.has(id)) out[id] = USE;
    else if (aux) out[id] = shown.last[id] > i ? WAIT : DONE;
  }
  shown.strokes.forEach((s, k) => {
    if (picked?.k === k) out[n + k] = SEL;
    else if (!f.final && shown.strokeAt[k] <= i) out[n + k] = shown.strokeAt[k] === i && i < frames.length - 1 ? NOW : INK;
  }); // 成图那一帧由 render.js 的 paintFinal 画
  return out;
}
function kinOf(thing) { // 点选的东西由什么作出来
  if (thing.k === undefined) return shown.objects[thing.id].from;
  const s = shown.strokes[thing.k];
  return [s.on, ...s.ends, shown.objects[s.on].from[0]];
}

/* 样子：c 颜色，w 粗细（点是半径），a 明暗 */
export function faint(st) { // 动态：用完的变淡，图越复杂淡得越多；全部：都一样清楚
  if (st !== DONE && st !== WAIT) return 1;
  if ($('aux').value === 'all' || st === WAIT) return 0.8;
  if (!shown.strokes.length) return 0.7;
  return shown.dim ||= Math.max(0.12, Math.min(0.34, 9 / shown.objects.filter((ob) => ob.type !== 'point' && shown.own.has(ob.id)).length));
}
const fresh = (st) => st === NOW || st === SEL;
export const curveStyle = (st) => ({ c: fresh(st) ? theme.red : theme.pencil, w: [0, 1.2, 1.2, 2, 2.2, 2.6, 4][st], a: st ? faint(st) : 0 });
export const inkStyle = (st) => ({ c: st === INK ? theme.ink : theme.red, w: st === SEL ? 4 : 3.4, a: st ? 1 : 0 });
export const dotStyle = (st) => ({ c: fresh(st) ? theme.red : theme.ink, w: st > WAIT ? 5 : 3.6, a: st ? faint(st) : 0 });
export const between = (a, b, t) => ({ // 两种样子之间。有一头不显示时，颜色和粗细跟着显示的那头
  c: blend(a.a ? a.c : b.c, b.a ? b.c : a.c, t),
  w: mix(a.a ? a.w : b.w, b.a ? b.w : a.w, t),
  a: mix(a.a, b.a, t),
});
