/* 顶上的 Kanon、Studio、Skill、About 四页，手机上收进菜单；以及 Kanon、Skill 两页上的拷贝。
 * 这两页的正文在 ../../skill/SKILL.md 和 ../../kanon/guide.md，打包时装进来；About 直接写在 index.html 里。 */
import { $, app, copy, src, narrow } from './dom.js';
import { GUIDE, SKILL, LESSON } from './data.js';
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
  const page = [...reading].find((main) => `#${main.id}` === location.hash)?.id ?? 'studio';
  if (page !== 'studio') { stop(); $('shelf').close(); }
  app.dataset.page = page;
  for (const main of reading) main.hidden = main.id !== page;
  for (const a of $('pages').querySelectorAll('a')) if (a.hash === `#${page}`) a.ariaCurrent = 'page'; else a.removeAttribute('aria-current');
}

let later = 0;
async function copyPage(main) {
  const { text, done } = COPIES[main.id], sent = main.querySelector('.sent'), ok = await copy(text);
  clearTimeout(later);
  sent.classList.toggle('bad', !ok);
  sent.textContent = ok ? done : '没能拷贝，选中全文再复制';
  later = setTimeout(() => { sent.textContent = ''; }, 6000);
}
function openIn(id) { location.hash = '#studio'; turnPage(); open(id); }
function openBlank() { // 打开空白稿，全选好，直接粘贴或者动手写
  openIn('blank'); turnTo('code');
  src.focus(); src.select();
}

function foldPages() { // 手机上四个页名收进菜单，点开才弹出来；电脑上平铺在顶上
  $('pages').toggleAttribute('popover', narrow.matches);
}

export function mountPages() {
  foldPages(); narrow.addEventListener('change', foldPages);
  $('pages').onclick = (e) => { if (narrow.matches && e.target.closest('a')) $('pages').hidePopover?.(); };
  for (const main of reading) {
    for (const el of main.querySelectorAll('pre.kn')) el.innerHTML = highlight(el.textContent);
    main.querySelector('.copy')?.addEventListener('click', () => copyPage(main));
    main.querySelector('.blank')?.addEventListener('click', openBlank);
  }
  document.querySelector('#skill .new')?.addEventListener('click', () => $('pick').click()); // Toy 里没有
  document.querySelector('#about .first').onclick = () => openIn(LESSON.id);
  addEventListener('hashchange', turnPage);
  turnPage();
}
