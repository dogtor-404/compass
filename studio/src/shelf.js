/* 选图：打开一份稿子，连同它的原稿；和“换一张图”那一页。 */
import { $, app, esc, src, store, here, narrow } from './dom.js';
import { DOCS, EXAMPLES, LESSON } from './data.js';
import { mine, create, discard, isEmpty } from './mine.js';
import { doc, hand as drawing, openDoc, becomeDoc } from './state.js';
import { anew } from './canvas/camera.js';
import { stop, show, setSpeed } from './player.js';
import { setText, syncRows, syncScroll, drawReset, pickName } from './editor.js';
import { check } from './verify.js';
import { turnTo, note } from './screen.js';
import { bring } from './reference.js';
import { openLesson, firstId } from './lesson.js';
import { enter } from './hand/hand.js';

export function lastId() { // 上次看的那一份，教程不算
  const id = store.get('kanon.doc');
  return id && id !== LESSON.id ? id : 'flower';
}
const saved = (d) => (d.mine ? d.mine.text : store.get(`kanon.${d.id}`)); // 用户改过的稿子

/* 还没有作法的图（bare）蒙成灰色。用户自己画通过了（见 ../score.js 的 lack），就变回彩色 */
const grey = (d) => !!d.bare && !store.get(`kanon.done.${d.id}`);
let passed = () => {};                             // 画通过了一张，还要做什么。见 ../toy/rank.js
export function whenPassed(f) { passed = f; }
export function settle(done) {
  if (!doc.bare) return;
  store.set(`kanon.done.${doc.id}`, done ? '1' : null);
  if (done) passed(doc);
  $('docth').classList.toggle('grey', grey(doc));
}

/* text：不给就用改过的那份，没改过用原稿；step：停在第几步，不给就停在开头；run：从那一步接着播放；hand：是不是动手画，不给就看情况 */
export function open(id, text, step, run, hand) {
  const found = DOCS.find((d) => d.id === id) ?? mine().find((d) => d.id === id);
  if (!found) return text ? open('blank', text, step, run, hand) : open(EXAMPLES[0].id); // 上次看的那份已经不在了。手上还有稿子就放进空白稿，从原来那一步接着
  if (doc.mine && doc !== found && isEmpty(doc)) discard(doc); // 什么都没写的不留
  openDoc(found, step, run);
  drawName();
  setText(text ?? saved(doc) ?? doc.text); drawReset(); enter(hand);
  anew(); stop();
  note(''); $('msg').textContent = ''; $('pic').classList.remove('stale'); $('say').classList.remove('old');
  turnTo(drawing || doc.ref || src.value.replace(/\/\/.*/g, '').trim() ? 'paper' : 'code'); // 有图的先看，动手画的先画，空白稿子先写
  bring(doc.ref); check();
  syncRows(); syncScroll(); openLesson(); show();
}

export function resume(last = JSON.parse(here.get('kanon.place')) || {}) { // 打开网页时：接着上次的。不给 last，就按标签页里记着的，见 player.js 的 place
  setSpeed(last.speed || 1);
  open(last.id || firstId(), last.text, last.at, last.playing, last.hand);
}

export function drawName() { // 画面右上角：现在是哪一份
  if (doc !== LESSON) store.set('kanon.doc', doc.id);
  if ($('docth').innerHTML !== doc.pic) $('docth').innerHTML = doc.pic;
  $('docth').classList.toggle('grey', grey(doc)); $('doct').textContent = doc.title; $('docs').ariaLabel = `换一张图，现在是${doc.title}`;
}
export function adopt() { becomeDoc(create()); drawName(); } // 空白稿动笔了，另存成“我的”里的一份

/* 换一张图。电脑上是盖在中间的对话框；手机上只盖住稿子、画面那一屏，顶上的照样能点，点“稿子”“画面”就收起来 */
const aim = (b, e) => b?.focus({ focusVisible: e?.detail === 0 }); // 用键盘打开的才亮框，点开的不亮
export function showShelf(e) {
  const d = $('shelf');
  drawShelf();
  d.setAttribute('closedby', narrow.matches ? 'closerequest' : 'any'); // 手机上点顶栏，不算点在外面
  if (narrow.matches) { stop(); d.show(); } else d.showModal();
  aim($('shelfs').querySelector('[aria-current=true]'), e);
}
function drawShelf() {
  const item = (d) => `<button data-doc="${d.id}" aria-current="${d === doc}"${grey(d) ? ' title="还没有作法"' : ''}><span class="pic${grey(d) ? ' grey' : ''}">${d.pic}</span><span>${esc(d.title)}</span>${saved(d) && d !== LESSON && !d.mine ? '<span class="mine">我的</span>' : ''}</button>`;
  const own = (d) => `<div class="own">${item(d)}<button class="x" data-del="${d.id}" aria-label="删掉${esc(d.title)}" title="删掉">×</button></div>`;
  const all = [...mine(), ...DOCS];
  $('shelfs').innerHTML = [...new Set(all.map((d) => d.group))]
    .map((g) => `<h2>${esc(g)}</h2><div class="shelf">${all.filter((d) => d.group === g).map((d) => (d.mine ? own(d) : item(d))).join('')}</div>`).join('');
}
function askDelete(b, e) { // 点一下先问，再点一下才删
  if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = '删掉？'; return; }
  const gone = mine().find((d) => d.id === b.dataset.del);
  discard(gone);
  if (doc === gone) open(EXAMPLES[0].id);
  if ($('shelf').open) drawShelf(); else showShelf(); // 手机上换了稿子会收起来，接着挑
  aim($('shelfs').querySelector('button'), e);
}

export function mountShelf() {
  mine();                                          // 以前的空白稿先搬好
  new MutationObserver(() => app.classList.toggle('choosing', $('shelf').open)).observe($('shelf'), { attributeFilter: ['open'] }); // 开着的时候，盖在下面的都藏起来
  $('docs').onclick = showShelf;
  narrow.addEventListener('change', () => { if ($('shelf').open) { $('shelf').close(); showShelf(); } }); // 手机横过来
  $('shelfs').onclick = (e) => {
    const b = e.target.closest('button');
    for (const x of $('shelfs').querySelectorAll('.sure')) if (x !== b) { x.classList.remove('sure'); x.textContent = '×'; }
    if (b?.dataset.del) askDelete(b, e); else if (b) { $('shelf').close(); if (b.dataset.doc !== doc.id) open(b.dataset.doc); if (doc.id === 'blank' && !narrow.matches) pickName(); } // 点的就是这一张，原样回去
  };
  $('reset').onclick = () => { store.set(`kanon.${doc.id}`, null); settle(false); open(doc.id, doc.text); };
}
