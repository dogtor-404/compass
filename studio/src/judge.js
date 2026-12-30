/* 像不像的计算，算法见 ../score.js。也放在另一个线程里算，不耽误画面。 */
import { Score, sourceOf } from './data.js';

// 先送一张图（px）找边缘并记住，再送描边（pts）来比对；open 是描边有没有悬空的头
const JUDGE = `
let ref;
onmessage = ({ data: d }) => postMessage({ id: d.id, r: judge(d) });
function judge(d) {
  if (d.px) { ref = Score.reference(d.px, d.w, d.h); return { w: d.w, h: d.h, at: ref.at }; }
  const best = upright(Score.fit(ref, d.pts, d.lean, d.keep), d), whole = (r, pts) => ({ ...r, ...Score.overlap(ref, pts, d.open) });
  return { best: whole(best, Score.move(best, d.pts)), here: whole(Score.rate(ref, d.pts), d.pts) };
}
function upright(f, d) { // 只差一度以内就摆正，分数几乎不变，图边也不歪
  if (Math.abs(d.lean + f.turn) > 0.02) return f;
  const g = { ...f, turn: -d.lean }, r = Score.rate(ref, Score.move(g, d.pts));
  return r.score > f.score - 0.005 && (!Score.lack(r) || Score.lack(f)) ? { ...g, ...r } : f;
}`;
let worker = null, here = null;                    // worker 是 false：后台线程起不来，用 here 在本线程算
let asked = 0, lost = () => {};
const jobs = new Map();                            // 还没回来的：编号 → 回来后做什么

export function whenLost(fn) { lost = fn; }        // 后台线程中途坏了，没算完的都作废，要重新问
export function ask(d, done) {
  d.id = ++asked; jobs.set(d.id, done);
  if (worker === null) start();
  if (worker) { worker.postMessage(d); return; }
  here ||= new Function('Score', `const self = {}; let onmessage; ${JUDGE}; return judge;`)(Score);
  setTimeout(() => answer({ id: d.id, r: here(d) }), 30);
}
function start() {
  try {
    worker = new Worker(URL.createObjectURL(new Blob([sourceOf('score'), JUDGE], { type: 'text/javascript' })));
    worker.onmessage = (e) => answer(e.data);
    worker.onerror = (e) => { e.preventDefault(); worker = false; jobs.clear(); lost(); };
  } catch { worker = false; }
}
function answer({ id, r }) {
  const done = jobs.get(id);
  jobs.delete(id); done?.(r);
}
