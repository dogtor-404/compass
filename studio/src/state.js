/* 几个组件共用的状态。
 *
 * 别的文件导入以后只能读；要改，就调用下面的函数。直接赋值的话，打包时会报错。
 * 镜头也是状态，只和画布有关，放在 canvas/camera.js，规矩一样。 */
import { DOCS } from './data.js';

export let doc = DOCS[0];          // 打开的是哪份稿子
export let now = null;             // 当前稿的检查结果。正在验算时是 null
export let shown = null;           // 正在显示的那次结果。当前稿画不出来时，留着上一次能画的
export let frames = [];            // 时间轴，由 timeline.js 的 build 排出来
export let at = 0;                 // 停在第几步
export let progress = 1;           // 这一步画到几成，1 是画完
export let playing = false;
export let picked = null;          // 点选的东西：{ id } 是点、线、圆，{ k } 是第 k 笔描边
export let aux = false;            // 在成图上铺出全部辅助线，见 timeline.js 的 whole
export let deep = false;           // 是否展开库函数
export let ref = null;             // 参考图：图片、大小、边缘和摆放位置，见 reference.js
export let goal;                   // 验算完要停在第几步。没指定时是 undefined
export let onward = false;         // 验算完接着播放：页面在播放中途重新载入过
export let opening = false;        // 刚换了稿子，第一次验算还没完
export let hand = false;           // 正在动手画，不是在播放，见 hand/hand.js
export let quiet = false;          // 动手画时又选了下一个动作：上一步画好的不再标红

/* 稿子和验算 */
export function openDoc(next, step, run = false) {
  doc = next; goal = step; onward = run; opening = true;
  shown = null; frames = []; at = 0; progress = 1; picked = null; aux = false;
}
export function becomeDoc(next) { doc = next; }  // 空白稿动笔以后另存成一份，画面和验算都接着用
export function forgetResult() { now = null; }
export function setResult(result, view, list, step) { // result：这次的结果；view：拿来显示的那次
  if (view !== shown) picked = null;
  now = result; shown = view; frames = list; at = step; progress = 1; aux = false;
  goal = undefined; onward = false; opening = false;
}

/* 时间轴 */
export function moveTo(step, p) { at = Math.max(0, Math.min(frames.length - 1, step)); progress = p; picked = null; aux = false; }
export function setAux(on) { aux = on; progress = 1; picked = null; }
export function setProgress(p) { progress = p; }
export function setPlaying(on) { playing = on; }
export function setDeep(on, list, step) { deep = on; frames = list; at = step; progress = 1; picked = null; aux = false; }

/* 动手画 */
export function setHand(on) { hand = on; quiet = false; picked = null; aux = false; }
export function setQuiet(on) { quiet = on; }

export function setPicked(thing) { picked = thing; progress = 1; }
export function setRef(next) { ref = next; }
