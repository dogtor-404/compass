/* 顶上的 Kanon、Studio、Skill 三页，以及 Kanon、Skill 两页上的拷贝。
 * 正文在 ../../skill/SKILL.md 和 ../../kanon/guide.md，打包时装进来。 */
import { $, app, copy, src } from './dom.js';
import { GUIDE, SKILL } from './data.js';
import { highlight } from './editor.js';
import { stop } from './player.js';
import { open } from './shelf.js';
import { turnTo } from './screen.js';

const reading = document.querySelectorAll('main.read');
const COPIES = { // 只有 Skill 没有语法，AI 写不出稿子，所以把写法一起带上
  skill: { text: `${SKILL}\n\n---\n\n${GUIDE}`, done: '已拷贝，和你的图一起发出去' },
  kanon: { text: GUIDE, done: '已拷贝' },
};

function turnPage() { // 看网址里 # 后面写的是哪一页
  const page = COPIES[location.hash.slice(1)] ? location.hash.slice(1) : 'studio';
  if (page !== 'studio') stop();
  app.dataset.page = page;
  for (const main of reading) main.hidden = main.id !== page;
  for (const a of $('pages').children) if (a.hash === `#${page}`) a.ariaCurrent = 'page'; else a.removeAttribute('aria-current');
}

let later = 0;
async function copyPage(main) {
  const { text, done } = COPIES[main.id], sent = main.querySelector('.sent'), ok = await copy(text);
  clearTimeout(later);
  sent.classList.toggle('bad', !ok);
  sent.textContent = ok ? done : '没能拷贝，选中全文再复制';
  later = setTimeout(() => { sent.textContent = ''; }, 6000);
}
function openBlank() { // 打开空白稿，全选好，直接粘贴或者动手写
  location.hash = '#studio'; turnPage();
  open('blank'); turnTo('code');
  src.focus(); src.select();
}

export function mountPages() {
  for (const main of reading) {
    for (const el of main.querySelectorAll('pre.kn')) el.innerHTML = highlight(el.textContent);
    main.querySelector('.copy').onclick = () => copyPage(main);
    main.querySelector('.blank')?.addEventListener('click', openBlank);
  }
  document.querySelector('#skill .new').onclick = () => $('pick').click();
  addEventListener('hashchange', turnPage);
  turnPage();
}
