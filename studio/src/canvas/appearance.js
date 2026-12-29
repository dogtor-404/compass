/* 每样东西该是什么样子：先定状态（不显示、等着用、正在用……），再由状态定颜色、粗细和明暗。
 * 正在画的、正在用的最清楚；直接决定下一次描边的线和圆留着，描完才收；别的线只在用到的前后两步淡淡地露一下；
 * 以后还要用的点留个小淡点；其余不显示。 */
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

/* 状态。0 是不显示；REST 是和这一步无关、要求全部显示时才出现的，WAIT 是刚用过或者等着用的，
 * KEEP 是留着等描边的；KIN 是点选的东西的依据，SEL 是点选的东西，INK 是描好的轮廓 */
export const REST = 1, WAIT = 2, KEEP = 3, USE = 4, NOW = 5, KIN = 6, SEL = 7, INK = 8;
const NEAR = 2;                                    // 线在用到的前后几步里淡淡地露着，免得忽然消失又冒出来

/* 第 i 步时每样东西是什么状态。前 n 个是点线圆，后面是描边 */
export function states(i, picked) {
  const n = shown.objects.length, out = new Uint8Array(n + shown.strokes.length), f = frames[i];
  if (!f) return out;
  const kin = new Set(picked && kinOf(picked));
  const all = $('aux').ariaPressed === 'true' || !shown.strokes.length; // 没有描边的稿子，作图线就是成品，一直留着
  for (const ob of shown.objects) {
    const id = ob.id, born = shown.born[id];
    if (ob.x === undefined) continue;
    if (picked?.id === id) out[id] = SEL;
    else if (kin.has(id)) out[id] = KIN;
    // 库函数里面的线画一遍就消失（见 render.js），展开时才一步步看。对称、旋转搬来的只看描边，也是展开时才看怎么作的
    else if (f.final || born > i || !(shown.own.has(id) || (frames[born].line === f.line && !f.copy && !f.passing.has(id)))) continue;
    else if (f.made.has(id)) out[id] = NOW;
    else if (f.uses.has(id)) out[id] = USE;
    else if (all) out[id] = REST;
    else if (ob.type === 'point') out[id] = shown.needs[id].some((j) => j > i) ? WAIT : 0;
    else out[id] = waiting(id, i);
  }
  shown.strokes.forEach((s, k) => {
    if (picked?.k === k) out[n + k] = SEL;
    else if (!f.final && shown.strokeAt[k] <= i) out[n + k] = shown.strokeAt[k] === i && i < frames.length - 1 ? NOW : INK;
  }); // 成图那一帧由 render.js 的 paintFinal 画
  return out;
}
function waiting(id, i) { // 这一步没用到的线和圆：留着、淡淡地露着，还是不显示
  const f = frames[i], here = (j) => frames[j].keep === f.keep; // 第 j 步和这一步在不在同一段
  const times = [shown.born[id], ...shown.needs[id]], past = times.filter((j) => j < i && here(j));
  if (past.length && (f.keep ? f.keep.has(id) : here(shown.born[id]))) return KEEP;
  if (f.copy) return 0;                            // 对称、旋转用不着辅助线
  return past.some((j) => j >= i - NEAR) || times.some((j) => j > i && j <= i + NEAR) ? WAIT : 0;
}
function kinOf(thing) { // 点选的东西由什么作出来
  if (thing.k === undefined) return shown.objects[thing.id].from;
  const s = shown.strokes[thing.k];
  return [s.on, ...s.ends, shown.objects[s.on].from[0]];
}

/* 样子：c 颜色，w 粗细（点是半径），a 明暗 */
const fresh = (st) => st === NOW || st === SEL;
export const curveStyle = (st) => ({ c: fresh(st) ? theme.red : theme.pencil, w: [0, 1.2, 1.2, 1.4, 2, 2.2, 2.6, 4][st], a: [0, 0.7, 0.2, Math.max(0.15, Math.min(0.6, 5 / shown.most))][st] ?? 1 });
export const inkStyle = (st) => ({ c: st === INK ? theme.ink : theme.red, w: st === SEL ? 4 : 3.4, a: st ? 1 : 0 });
export const dotStyle = (st) => ({ c: fresh(st) ? theme.red : theme.ink, w: [0, 3.6, 3][st] ?? 5, a: [0, 0.7, 0.35][st] ?? 1 });
export const passingStyle = (ob) => (ob.type === 'point' ? { c: theme.ink, w: 3, a: 0.5 } : { c: theme.pencil, w: 1.4, a: 0.6 }); // 画一遍就消失的
export const between = (a, b, t) => ({ // 两种样子之间。有一头不显示时，颜色和粗细跟着显示的那头
  c: blend(a.a ? a.c : b.c, b.a ? b.c : a.c, t),
  w: mix(a.a ? a.w : b.w, b.a ? b.w : a.w, t),
  a: mix(a.a, b.a, t),
});
