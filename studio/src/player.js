/* 逐步播放：走到第几步、放到几成，以及“说明、进度条、按钮”这一排。 */
import { $, src, here, typing } from './dom.js';
import { LESSON } from './data.js';
import { doc, ref, shown, now, frames, at, goal, onward, progress, playing, deep, aux, hand, moveTo, setAux, setProgress, setPlaying, setDeep, setPicked } from './state.js';
import { build, describe, lastStep, lineOf, codeAt } from './timeline.js';
import { render, stale } from './canvas/render.js';
import { moved, refit } from './canvas/camera.js';
import { markLines, reveal } from './editor.js';
import { drawCard } from './card.js';
import { turnHand, cancel } from './hand/hand.js';

const ICON = { play: 'M3 1.5v13L14 8z', pause: 'M3 2h4v12H3zM9 2h4v12H9z' };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let speed = 1;

/* ── 画面 ── */
let raf = 0, last = 0, spent = 0;                  // last：上一帧的时刻；spent：这一步已经放了几毫秒
export function draw() { stale(); again(); }       // 同一帧里要求多少次都只画一次
export function again() { raf ||= requestAnimationFrame(tick); } // 只有动手画的那一层变了

// 每一帧往前走一点。偶尔有一帧慢了就慢半拍接着画，不跳过去
function tick(t) {
  raf = 0;
  const f = frames[at];
  if (f && (progress < 1 || playing)) {
    spent += last ? Math.min(t - last, 34) * speed : 0; last = t;
    if (progress < 1) setProgress(Math.min(1, spent / f.dur));
    if (spent >= f.dur) {
      if (playing && at < frames.length - 1) return go(at + 1); // 这一帧只换文字，下一帧再画图，两件事不挤在一起
      stop();
    }
  } else last = 0;
  render();
  $('fit').hidden = $('whole').hidden = !moved;    // 拖动、缩放过才用得着
  $('ref').classList.toggle('early', playing || progress < 1 || at < lastStep() || (!ref && $('state').hidden) || (hand && !ref?.sure)); // 画到最后、停下来了，才亮出结论和像不像。动手画到一半，对得上了才说像不像
  if (progress < 1 || playing) raf ||= requestAnimationFrame(tick); else last = 0;
}

// 状态变了：说明、按钮、画面、代码区的记号和卡片都跟上
export function show() {
  const n = frames.length - 1, f = frames[at], code = f?.line ? codeAt(f.line) : '';
  $('bar').max = Math.max(0, n); $('bar').value = at; $('bar').disabled = n < 0;
  $('cnt').textContent = !f ? '' : f.final ? (aux ? '全部辅助线' : '成图') : at ? `第 ${at} / ${lastStep()} 步` : '开始';
  const total = $('msg').querySelector('dl div:last-child dd'); // 稿子下面那排数里的“步”，见 verify.js 的 statsRow
  if (total) total.textContent = lastStep();
  $('fin').textContent = f?.final && !aux ? '看辅助线' : '看成图'; $('fin').disabled = !frames.at(-1)?.final;
  $('say').classList.toggle('coded', !!code); $('from').hidden = !code; $('from').textContent = code && `${f.line}　${code}`; $('from').title = '到稿子里看这一行';
  $('word').innerHTML = f ? describe(f) : '正在一步步验算，算完就能看图';
  $('prev').disabled = at <= 0; $('next').disabled = at >= n; $('run').disabled = n < 1; $('try').classList.toggle('main', !n && doc !== LESSON); // 还没有作法：没什么可播放的，亮的是“动手画”。教程自己会说该做什么
  $('deep').hidden = !shown?.steps.some((s) => s.inner);
  draw(); markLines(); drawCard(); keep();
}

/* 放到哪里随时记着。页面中途重新载入（网页换了新版、手机内存不够）时从这里接上，见 main.js */
export const place = () => ({ id: doc.id, at: goal ?? (frames.length ? at : undefined), playing: playing || onward, speed, hand });
function keep() { if (frames.length) here.set('kanon.place', JSON.stringify(place())); }
export function setSpeed(v) { $('speed').value = v; speed = +$('speed').value || 1; }

/* ── 走到哪一步 ── */
export function go(step, animate = true) {
  if (!frames.length) return;
  if (hand && step !== lastStep()) turnHand(false); // 动手画只在最后一步上，往回看就是在播放了
  moveTo(step, animate && !calm.matches ? 0 : 1); spent = 0;
  show();
  if (shown === now) reveal(frames[at].line);
}
export function stop() { setPlaying(false); drawRun('播放', ICON.play); keep(); } // 正在画的这一笔会画完
export function play() {
  if (playing) return stop();
  if (!frames.length) return;
  turnHand(false); setPlaying(true); drawRun('暂停', ICON.pause);
  go(at === frames.length - 1 ? 0 : at + 1);
}
function drawRun(label, d) { $('run').ariaLabel = label; $('run').querySelector('path').setAttribute('d', d); }

export function select(thing) { // 点选一样东西；null 是取消
  stop(); setPicked(thing);
  draw(); markLines(); drawCard();
  if (thing && shown === now) reveal(lineOf(thing));
}
function toggleDeep() { // 展开或收起库函数，停在稿子的同一行
  if (!frames.length) return;
  stop();
  const { line } = frames[at], end = at === frames.length - 1, list = build(shown, !deep);
  setDeep(!deep, list, end ? list.length - 1 : Math.max(0, list.findIndex((f) => f.line === line)));
  $('deep').ariaPressed = deep;
  show();
}

export function mountPlayer() {
  const walk = (step, animate) => { stop(); go(step, animate); };
  $('prev').onclick = () => walk(at - 1);
  $('next').onclick = () => walk(at + 1);
  $('run').onclick = play;
  $('bar').oninput = (e) => walk(+e.target.value, false);
  $('fin').onclick = () => { // 先到成图，再在成图上铺出、收掉全部辅助线
    if (!frames[at].final) return walk(frames.length - 1);
    stop(); setAux(!aux); refit(); show();
  };
  setSpeed(1); $('speed').onchange = () => { setSpeed($('speed').value); keep(); };
  $('deep').onclick = toggleDeep;
  for (const b of [$('dots'), $('lab')]) b.onclick = () => { b.ariaPressed = b.ariaPressed !== 'true'; draw(); };
  addEventListener('keydown', (e) => {
    if ((typing && e.target === src) || e.target.matches('select,input') || e.metaKey || e.ctrlKey || document.querySelector('dialog[open],.app:not([data-page=studio])')) return;
    if (hand) { if (e.key === 'Escape') cancel(); return; }
    if (e.key === 'ArrowLeft') walk(at - 1); else if (e.key === 'ArrowRight') walk(at + 1); else if (e.key === 'Escape') select(null);
  });
}
