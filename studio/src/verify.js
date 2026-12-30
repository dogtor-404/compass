/* 验算：把稿子交给检查器，再把结论和报错写到页面上。
 * 放在另一个线程里做，算得久也不耽误打字和播放。只有检查器能给出结论。 */
import { $, esc, src, store } from './dom.js';
import { Kanon, LIB, LESSON, sourceOf } from './data.js';
import { doc, now, shown, frames, at, deep, ref, goal, onward, opening, hand, forgetResult, setResult } from './state.js';
import { build, lastStep } from './timeline.js';
import { refit } from './canvas/camera.js';
import { place } from './canvas/underlay.js';
import { show, play } from './player.js';
import { match } from './reference.js';
import { note } from './screen.js';
import { whole, coach } from './lesson.js';
import { bounce, landed } from './hand/hand.js';

/* ── 后台线程 ── */
const WORKER = `
let lib;
onmessage = (e) => {
  if (e.data.lib) { lib = e.data.lib; return; }
  let r, error;
  try { r = Kanon.check(e.data.text, lib); } catch (x) { error = String(x && x.message || x); }
  postMessage({ id: e.data.id, r, error });
};`;
let worker = null, workerUrl = '', alone = false;  // alone：后台线程起不来，只能在本线程算
let busy = false, job = 0;                         // job：第几次验算，旧的那次回来就不理

function getWorker() { // 起不来就返回 null
  if (worker || alone) return worker;
  try {
    workerUrl ||= URL.createObjectURL(new Blob([sourceOf('checker'), WORKER], { type: 'text/javascript' }));
    worker = new Worker(workerUrl);
    worker.onmessage = (e) => { busy = false; if (e.data.id === job) finish(e.data.r, e.data.error); };
    worker.onerror = (e) => { e.preventDefault(); worker = null; alone = true; if (busy) check(); };
    worker.postMessage({ lib: LIB });
  } catch { worker = null; alone = true; }
  return worker;
}
function checkHere(id, text) {
  if (id !== job) return;
  let r, error;
  try { r = Kanon.check(text, LIB); } catch (x) { error = String(x?.message || x); }
  finish(r, error);
}

/* ── 一次验算：waiting → check → finish ── */
let soon = 0, slow = 0;
export function waiting() { // 稿子变了，原来的结论作废
  forgetResult(); job++; match();
  tell('wait', '… 验算中'); $('save').disabled = true; $('msg').className = 'old';
  clearTimeout(slow);
  slow = setTimeout(() => { if (shown) note('正在验算改过的稿子，图还是改之前的'); }, 500);
}
export function checkSoon() { clearTimeout(soon); soon = setTimeout(check, 120); } // 停下来不打字了再算
export function check() {
  clearTimeout(soon); waiting();
  if (busy && worker) { worker.terminate(); worker = null; } // 旧的那次不用算完了
  busy = true;
  const id = job, text = whole(src.value), w = getWorker();
  if (w) w.postMessage({ id, text }); else setTimeout(checkHere, 30, id, text);
}
let refusal = () => null;                          // 有的地方打的字要先过检测，没过的不画。返回一条报错，能用的返回 null
export function setRefusal(f) { refusal = f; }     // 见 ../toy/words.js
function finish(r, error) {
  busy = false; clearTimeout(slow);
  if (bounce(r, error)) return;                    // 点出来的一笔画不成，已经退回去重新算了
  const refused = refusal();
  if (refused) { r = paper({ status: 'reject', complete: false, problems: [refused] }); error = undefined; }
  $('msg').className = '';
  if (error) { // 检查器自己出了错，不能当成稿子的结论
    tell('undecided', '检查器出错了'); $('msg').textContent = error; note('');
    return;
  }
  const view = viewOf(r), list = build(view, deep), newRef = ref && (opening || !ref.k), run = onward;
  setResult(r, view, list, stepFor(list));
  $('save').disabled = r.status !== 'pass' || !r.steps.length;
  tell(r.status, r.status === 'pass' && !r.steps.length ? '还没有步骤' : { pass: '', reject: '✕ 拒绝', undecided: '? 无法判定' }[r.status]);
  $('msg').innerHTML = r.problems.length ? `${r.problems.map(problemRow).join('')}<button id="tellai">拷贝报错，发给 AI 改</button>` : r.stats ? statsRow(r.stats) : '';
  note(noteFor(r, view));
  $('pic').classList.toggle('stale', view !== r); $('say').classList.toggle('old', view !== r);
  refit();
  if (newRef) place();
  show(); match(newRef);
  if (run && at < frames.length - 1) play();
  coach(); landed();
}

const paper = (more) => Object.assign(Kanon.check('', LIB), { lines: [], blank: true }, more); // 只有 P、Q 的白纸
function viewOf(r) { // 拿哪次结果来显示
  if (r.blank) return r;
  if (r.complete || r.steps.length || !r.problems.length) { r.lines = src.value.split('\n'); return r; }
  return shown ?? paper();                         // 一打开就有错，没有旧图可留
}
function stepFor(list) { // 停在第几步
  const end = list.length - 1;
  if (hand) return lastStep(list);
  if (goal !== undefined) return Math.max(0, Math.min(goal, end));
  if (opening && doc !== LESSON) return 0;         // 刚点进来先看参考图，按播放再从头画。教程接着上次写到的地方
  return !at || at >= lastStep(frames) ? lastStep(list) : Math.min(at, lastStep(list)); // 改稿时还在开头或已经到最后的，停在最后一步作图上，不跳到成图，刚写的线才看得见
}

/* ── 写到页面上 ── */
const MEANING = { reject: '有地方写错或作不出来，看稿子下面的说明', undecided: '算式太大，下不了结论，不算通过' };
function tell(cls, text) { // 有错、下不了结论才说，放在比对结果左边；手机上“稿子”旁边另有一个记号。作得出来的不说，免得和像不像原图的“通过”分不清
  $('state').className = $('mark').className = cls; $('state').textContent = text; $('state').title = MEANING[cls] ?? '';
  $('ref').classList.toggle('wrong', !!MEANING[cls]);
  $('state').hidden = $('mark').hidden = !text || (src.value === doc.text && /pass|wait/.test(cls)); // 没改过的示例都验算过，不用再算给人看
  $('mark').textContent = cls === 'wait' ? '…' : /^[✕?]/.test(text) ? text[0] : cls === 'undecided' ? '!' : '';
}
function problemRow({ line, message, inner }) {
  const where = inner ? `（在 ${esc(inner.fn)} 里，${esc(inner.src)} 第 ${inner.line} 行）` : '';
  return `<button data-line="${line}">第 ${line} 行　${esc(message)}${where}</button>`;
}
function statsRow(s) { // 步数和播放的是同一个，由 player.js 的 show 填上
  return `<dl>${[['直线', s.lines], ['圆', s.circles], ['描边', s.strokes], ['步', '']].map(([t, n]) => `<div><dt>${t}</dt><dd>${n}</dd></div>`).join('')}</dl>`;
}
function noteFor(r, view) { // 画面和当前稿对不上时，说清楚是怎么回事
  const first = r.problems[0], line = first?.line;
  if (view.blank) return `第 ${line} 行有错，改好就能出图`;
  if (view !== r) return `这是上一次能画出来的图。现在的稿子第 ${line} 行有错`;
  return !r.complete && first ? `第 ${line} 行作不出来，图只画到它前面` : doc.mine?.lost ? notKept() : '';
}
let warned = null;                                 // 哪一份说过没存进去
function notKept() { // 动手画的时候只说一次，画完下一笔就收起来，不然一直盖着要点的图
  if (hand && warned === doc) return '';
  warned = doc;
  return `这份没能存进浏览器，关掉网页就没了。${store.help}`;
}
