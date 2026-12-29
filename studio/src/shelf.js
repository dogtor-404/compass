/* 选图：打开一份稿子，连同它的原稿；和“换一张图”那一页。 */
import { $, esc, src, store } from './dom.js';
import { DOCS, EXAMPLES, LESSON } from './data.js';
import { doc, openDoc } from './state.js';
import { follow } from './canvas/camera.js';
import { stop, show } from './player.js';
import { setText, syncRows, syncScroll, drawReset } from './editor.js';
import { check } from './verify.js';
import { turnTo, note } from './screen.js';
import { bring } from './reference.js';
import { openLesson } from './lesson.js';

export function lastId() { // 上次看的那一份，教程不算
  const id = store.get('kanon.doc');
  return id && id !== LESSON.id ? id : 'flower';
}
const saved = (d) => store.get(`kanon.${d.id}`);   // 用户改过的稿子

/* 还没有作法的图（bare）蒙成灰色。用户自己推出来了，检查通过、和原图也够像，就变回彩色 */
const grey = (d) => !!d.bare && !store.get(`kanon.done.${d.id}`);
export function settle(done) {
  if (!doc.bare) return;
  store.set(`kanon.done.${doc.id}`, done ? '1' : null);
  $('docth').classList.toggle('grey', grey(doc));
}

/* text：不给就用改过的那份，没改过用原稿；step：停在第几步，不给就停在开头；run：从那一步接着播放 */
export function open(id, text, step, run) {
  const found = DOCS.find((d) => d.id === id);
  if (!found) return open(EXAMPLES[0].id);         // 上次看的那份已经不在示例里了
  openDoc(found, step, run);
  if (doc !== LESSON) store.set('kanon.doc', doc.id);
  $('docth').innerHTML = doc.pic; $('docth').classList.toggle('grey', grey(doc)); $('doct').textContent = doc.title; $('docs').ariaLabel = `换一张图，现在是${doc.title}`;
  setText(text ?? saved(doc) ?? doc.text); drawReset();
  follow(); stop();
  note(''); $('msg').textContent = ''; $('pic').classList.remove('stale'); $('say').classList.remove('old');
  turnTo(doc.ref || src.value.replace(/\/\/.*/g, '').trim() ? 'paper' : 'code'); // 有图的先看，空白稿子先写
  bring(doc.ref); check();
  syncRows(); syncScroll(); openLesson(); show();
}

export function showShelf() {
  const item = (d) => `<button data-doc="${d.id}" aria-current="${d === doc}"${grey(d) ? ' title="还没有作法"' : ''}><span class="pic${grey(d) ? ' grey' : ''}">${d.pic}</span><span>${esc(d.title)}</span>${saved(d) && d !== LESSON ? '<span class="mine">改过</span>' : ''}</button>`;
  $('shelfs').innerHTML = [...new Set(DOCS.map((d) => d.group))]
    .map((g) => `<h2>${esc(g)}</h2><div class="shelf">${DOCS.filter((d) => d.group === g).map(item).join('')}</div>`).join('');
  $('shelf').showModal();
  $('shelfs').querySelector('[aria-current=true]')?.focus();
}

export function mountShelf() {
  $('docs').onclick = showShelf;
  $('shelfs').onclick = (e) => { const b = e.target.closest('[data-doc]'); if (b) { $('shelf').close(); open(b.dataset.doc); } };
  $('reset').onclick = () => { store.set(`kanon.${doc.id}`, null); settle(false); open(doc.id, doc.text); };
}
