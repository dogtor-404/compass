/* 动手画：点一个动作，它就一个一个地问，在图上点着回答；答完就画出一笔，同时写进稿子。手机上不用打字。
 *
 *   acts.js    有哪些动作，各问什么、写哪一句      aim.js     图上有什么可点，只管算
 *   finger.js  手指按下、滑动、松开                paint.js   小圈、画出来的样子和放大镜
 *   trace.js   描边时一路滑过了哪几段，只管算       draft.js   把这一笔写进稿子，只管文字
 *
 * 这里管的是：选了哪个动作、问到哪里、撤销，还有写进去以后的事。写进去照常验算，
 * 没通过就退回原样，所以稿子里不会留下画不出来的一步。 */
import { $, app, src, typing, narrow } from '../dom.js';
import { LESSON } from '../data.js';
import { doc, now, shown, frames, hand, setHand, setQuiet, moveTo } from '../state.js';
import { lastStep } from '../timeline.js';
import { follow, refit, stepBack } from '../canvas/camera.js';
import { draw, again, show, go, stop, play } from '../player.js';
import { check } from '../verify.js';
import { visit } from '../editor.js';
import { redrawLesson, nextTap } from '../lesson.js';
import { ACTS, ICONS } from './acts.js';
import { survey, spotAt, same, near, shapeOf, pieces } from './aim.js';
import { pen, read, isInk, dropLast } from './draft.js';
import { letGo, lookAgain, closeUp } from './finger.js';

let tool = '';                                     // 选了哪个动作，画完一笔还选着，接着问下一笔
let said = [], trail = [];                         // 已经答了什么；每次答之前的 said，退一步用
let width = [], last = null;                       // 圆规上次量的两个点；刚描了一段的圆，可以接着描完整个
let chosen = null;                                 // 对称、旋转要搬哪几句
export let asked = null;                           // 正在问的，见 acts.js 的 ask
export let hot = null;                             // 按着、指着的那个按钮
export let beckon = null;                          // 教程里接下来该点图上哪里
let told = '';                                     // 临时说的一句，下次点就没了

export const act = () => ACTS[tool];
const seen = () => (shown.seen ||= survey(shown));
function units() { // 稿子里描好的每一句，和它描出来的样子
  return (shown.units ||= read(shown.lines.join('\n')).filter(isInk).map((u) => ({ ...u, marks: shown.strokes.filter((s) => s.line >= u.from && s.line <= u.to).map((s) => shapeOf(shown, s)) })));
}
export const facts = (more = []) => ({ s: seen(), said: said.concat(more), width, last, units: units(), chosen }); // 见 acts.js 开头的 h。more：接着答这个会怎样
const sound = () => shown?.status === 'pass' && (!now || now === shown); // 稿子没有错，才能接着画。正在验算时照上一次的来

/* ── 问和答 ── */
function use(name) { // 换一个动作，或者从头答
  const no = sound() ? ACTS[name].blocked?.(seen()) : ' ';
  if (no) { if (now) say(no); else later(() => use(name)); return; } // 刚画的还没验算完，算完也许就能用了
  letGo(); zoomOut(); clear(name); last = null;
  setQuiet(true); say(''); draw();
}
function clear(next) { tool = next; said = []; trail = []; chosen = null; }
export function answer(it) { // it：点中的点、线、一段、描好的一笔，或者按钮上的
  const no = asked.why?.(it);
  if (no) return say(no);
  if (asked.go) { chosen = new Set(chosen); if (!chosen.delete(it)) chosen.add(it); return say(''); }
  const was = said;
  said = said.concat(it);
  const next = act().ask(facts()), old = !next && act().refuse?.(facts());
  if (old) { said = was; return say(old); }
  zoomOut();
  if (!next) return write();
  trail.push(was);
  if (next.go) chosen = new Set(act().choose(facts())); // 先替用户挑好要搬哪几笔
  goOn();
}
function goOn() { say(''); if (asked?.look) closeUp(asked.look); }
function press(i) { // 按了下面的按钮
  const { label, it } = asked.keys[i], mine = tool;
  if (now) answer(it); else later(() => { const same = tool === mine && asked?.keys?.find((k) => k.label === label); if (same) answer(same.it); });
}
function zoomOut() { if (stepBack()) draw(); }     // 刚才为了点得准凑近过，见 finger.js 的 closer
function say(text) { told = text; hot = null; drawPanel(); again(); }
export const miss = (text) => say(text);

const waiting = [];                                // 上一笔还没验算完就又点了：先记着，算完接着来
export function later(what) { waiting.push(what); say('正在验算，算完就接着画'); }

/* ── 写进稿子，等检查器说行不行 ── */
const past = [];                                   // 每次改之前的稿子：{ text, typed 是不是打字改的 }
let hope = null;                                   // 刚写进去、还没验算完的一笔：{ back 原来的稿子, show 要不要从头画给用户看, inked 描的是哪个圆 }
let before = '', mine = false;                     // before：稿子现在的样子；mine：正在改稿子的是这里，不是打字
function write() {
  const back = src.value, t = pen(back, shown), [first, more] = said;
  act().write(t, facts());
  if (tool === 'circle') width = said.slice(1);
  const next = t.text(), end = read(next).at(-1);
  past.push({ text: back });
  clear(tool); last = null; told = '';
  put(next);
  hope = {
    back, inked: !more && first.chosen && first.c.type === 'circle' && first.c.name,
    show: !!end && !back.includes(next.split('\n').slice(end.from - 1, end.to).join('\n')), // 补在前面的，比如另一个交点，不用从头画
  };
  drawPanel();
}
function put(text) {
  mine = true; src.value = text; src.dispatchEvent(new Event('input')); mine = false;
  check();                                         // 点一下就要看到结果，不等打字停下来的那一会儿
}
export function bounce(r, error) { // 验算完了，先看这一笔成没成。没成就退回去，返回 true
  if (!hope || (!error && r.status === 'pass')) return false;
  const { back } = hope;
  hope = null; waiting.length = 0; past.pop(); told = `这一笔画不出来：${error ? '检查器出错了' : r.problems[0].message}`;
  put(back);
  return true;
}
export function landed() { // 验算完了，图也换上了
  const { show: anew, inked } = hope ?? {};
  hope = null;
  if (!hand) return;
  renewAll();
  if (inked) last = seen().curves.find((c) => c.name === inked && pieces(seen(), c).length > 1 && !shown.strokes.some((k) => k.shape === 'circle' && k.on === c.id)) ?? null;
  if (anew) { setQuiet(false); go(lastStep()); }
  drawPanel();
  while (now && waiting.length) waiting.shift()();
  lookAgain();
}
function renewAll() { // 接着答，手上的点和线换成新结果里的。有一样找不到了就从头答
  width = renew(width) ?? []; last = null;
  const [now, ...before] = [said, ...trail].map(renew);
  if (!now || before.includes(null)) return clear(tool);
  said = now; trail = before;
  if (chosen) chosen = new Set(act().choose(facts()));
}
function renew(list) { // 找不到返回 null
  if (list.length && !sound()) return null;
  const next = list.map((x) => (typeof x === 'number' ? x : /line|circle/.test(x.type) ? seen().curves.find((c) => same(c, x)) : spotAt(seen(), x)));
  return next.includes(undefined) ? null : next;
}

function undo() { // 问到一半的先退一步；然后一笔一笔退回去
  letGo(); zoomOut(); waiting.length = 0; last = null;
  if (trail.length) { said = trail.pop(); chosen = null; return goOn(); }
  const text = past.pop()?.text ?? (doc.mine ? dropLast(src.value) : null);
  if (text !== null) { hope = null; put(text); }
  say('');
}
function typed() { // 打字改的也能撤销：两次点之间打的字算一次
  if (!mine && !past.at(-1)?.typed) past.push({ text: before, typed: true });
  before = src.value;
}

/* ── 底下的面板 ── 上面是问的话，下面一排是动作；要用按钮回答的时候，换成答案 */
let rolled = 0;                                    // 那排动作横着滑到了哪里
export function drawPanel() {
  if (!hand) return;
  asked = tool && sound() ? act().ask(facts()) : null;
  const bad = !!now && !sound(), row = asked?.go ? [{ label: asked.go, main: true, why: !chosen.size }] : asked?.keys?.map((k) => ({ ...k, why: whyNot(k.it) })) ?? [];
  const tip = nextTap(tool, said), best = tip?.rest && row.findIndex(({ it }) => it?.every?.((p) => tip.rest.some((q) => near(p, q)))); // 教程里接下来该点的
  beckon = tip?.rest && best < 0 && asked?.tap ? tip.rest[0] : null;
  tell(bad ? `第 ${now.problems[0]?.line} 行有错，改好才能接着画` : told || asked?.text || (read(src.value).length || doc === LESSON ? '点下面一个动作，接着画' : `点一个动作开始画${typing ? `。有写好的稿子，${narrow.matches ? '到“稿子”里粘贴' : '粘贴到左边'}` : ''}`));
  $('knobs').innerHTML = bad ? '<button type="button" data-knob="fix">去看看</button>' : asked?.side ? `<button type="button" data-knob="side">${asked.side.label}</button>` : '';
  $('undo').ariaLabel = $('undo').title = trail.length ? '退一步' : '撤销';
  $('undo').ariaDisabled = !(trail.length || past.length || (doc.mine && read(src.value).length)); $('undo').classList.toggle('next', !!tip?.undo);
  $('watch').ariaDisabled = !frames.some((f) => f.line);
  drawRow(row, best); drawActs(bad, tip);
}
function tell(text) { // 一小句一个 span，换行就不会断在词中间，见 hand.css
  if (text !== $('tell').textContent) $('tell').replaceChildren(...text.match(/[^，。？：]+[，。？：]?/g).map((t) => Object.assign(document.createElement('span'), { textContent: t })));
}
const whyNot = (it) => asked.why?.(it) || (!act().ask(facts(it)) && act().refuse?.(facts(it))) || '';
function drawRow(row, best) {
  const bar = $('picks'), typing = $('hand').contains(document.activeElement) && document.activeElement;
  if (!$('acts').hidden) rolled = $('acts').scrollLeft;
  $('acts').hidden = !!row.length; bar.hidden = !row.length;
  if (!row.length) $('acts').scrollLeft = rolled;
  bar.innerHTML = row.map(({ label, main, why }, i) => `<button type="button" data-i="${i}" class="${main ? 'main' : ''}${i === best ? ' next' : ''}"${why ? ' aria-disabled="true"' : ''}>${label}</button>`).join('');
  if (typing && !typing.getClientRects().length) (row.length ? bar : $('acts')).querySelector('button:not([aria-disabled=true])')?.focus({ preventScroll: true }); // 按钮换了一批，键盘还停在这里
}
function drawActs(bad, tip) {
  for (const b of $('acts').children) {
    const name = b.dataset.act;
    b.ariaPressed = name === tool; b.ariaDisabled = bad || !sound() || !!ACTS[name].blocked?.(seen());
    b.classList.toggle('next', tip?.act === name);
  }
}

/* ── 进来和出去 ── */
export function turnHand(on) { // on：换成动手画；否则回到播放
  if (on === hand) return;
  setUp(on);
  if (on) { stop(); if (frames.length) moveTo(lastStep(), 1); }
  follow(); refit(true); show(); drawPanel(); redrawLesson();
}
function setUp(on) {
  setHand(on); letGo();
  clear(''); width = []; last = null; asked = null; hot = null; beckon = null; told = ''; waiting.length = 0;
  $('hand').hidden = !on; app.classList.toggle('hand', on);
}
export function enter(on = (narrow.matches || !typing) && (doc === LESSON || (!doc.ref && !read(src.value).length))) { // 换了稿子。手机上、不能打字的地方，教程和空白稿直接动手画
  past.length = 0; hope = null; before = src.value;
  setUp(on); drawPanel();
}

export function mountHand() {
  $('acts').innerHTML = Object.entries(ACTS).map(([name, a]) => `<button type="button" data-act="${name}" aria-pressed="false">${a.icon}<span>${a.name}</span></button>`).join('');
  $('undo').innerHTML = ICONS.undo; $('watch').innerHTML = ICONS.play;
  const button = (e) => e.target.closest('button'), off = (b) => b.ariaDisabled === 'true';
  $('acts').onclick = (e) => { const b = button(e); if (b) use(b.dataset.act); };
  $('undo').onclick = (e) => { if (!off(e.currentTarget)) undo(); };
  $('watch').onclick = (e) => { if (!off(e.currentTarget)) { turnHand(false); moveTo(0, 1); play(); } };
  $('knobs').onclick = (e) => { const b = button(e); if (b?.dataset.knob === 'fix') visit(now?.problems[0]?.line); else if (b) answer(asked.side.it); };
  $('picks').onclick = (e) => {
    const b = button(e);
    if (!b) return;
    if (!asked.go) press(b.dataset.i); else if (!off(b)) { if (now) write(); else later(() => { if (asked?.go && chosen.size) write(); }); }
  };
  const point = (b) => { const next = (b && asked?.keys?.[b.dataset.i]) || null; if (next !== hot) { hot = next; again(); } }; // 按住、指着一个答案，图上先画出来看看
  $('picks').addEventListener('pointerdown', (e) => point(button(e)));
  $('picks').addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') point(button(e)); });
  $('picks').addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) point(e.target); });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'focusout']) $('picks').addEventListener(type, () => point(null));
  $('try').onclick = () => turnHand(true);
  src.addEventListener('input', typed);
  rove($('acts'));
}
function rove(bar) { // 键盘：整排只占一个 Tab，左右键在里面走。浏览器自己会的（focusgroup）就不用管
  if ('focusGroup' in HTMLElement.prototype) return;
  const items = [...bar.querySelectorAll('button')], only = (b) => items.forEach((x) => { x.tabIndex = x === b ? 0 : -1; });
  only(items[0]);
  bar.addEventListener('focusin', (e) => { if (items.includes(e.target)) only(e.target); });
  bar.addEventListener('keydown', (e) => {
    const i = items.indexOf(e.target), to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: items.length - 1 }[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault(); items[(to + items.length) % items.length].focus();
  });
}
export function cancel() { if (trail.length) undo(); } // Esc：退一步
