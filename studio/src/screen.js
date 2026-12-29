/* 整个页面的布局：手机上页名收进菜单、两屏切换、弹出键盘时让位、画面上的提示条、对话框的关闭。 */
import { $, app, src, narrow } from './dom.js';
import { stop } from './player.js';

/* 手机上稿子（code）和画面（paper）各占一屏；电脑上两边都在，切换不起作用 */
export function turnTo(v) {
  if (v === 'code' && narrow.matches) stop();
  if (v === 'paper' && narrow.matches && document.activeElement === src) src.blur(); // 收起键盘
  if (narrow.matches) $('shelf').close();           // 换图那一页就盖在这一屏上
  app.dataset.view = v;
  for (const b of $('tabs').children) b.ariaPressed = b.dataset.view === v;
}

export function note(text) { $('note').textContent = text; $('note').hidden = !text; } // 画面上的提示条，空的就收起来

function makeRoom() { // 手机弹出键盘时，只留图和稿子
  const coarse = matchMedia('(pointer:coarse)').matches;
  if (window.visualViewport && coarse) app.style.setProperty('--vh', `${visualViewport.height}px`);
  app.classList.toggle('typing', coarse && document.activeElement === src);
}

function closeOutside(d) { // 点对话框外面就关上
  d.addEventListener('click', (e) => {
    const b = d.getBoundingClientRect();
    if (e.target === d && (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)) d.close();
  });
}

function foldPages() { // 手机上四个页名收进菜单，点开才弹出来；电脑上平铺在顶上
  $('pages').toggleAttribute('popover', narrow.matches);
}

export function mountScreen() {
  foldPages(); narrow.addEventListener('change', foldPages);
  $('pages').onclick = (e) => { if (narrow.matches && e.target.closest('a')) $('pages').hidePopover?.(); };
  $('tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) turnTo(b.dataset.view); };
  window.visualViewport?.addEventListener('resize', makeRoom);
  src.addEventListener('focus', makeRoom); src.addEventListener('blur', makeRoom);
  for (const d of document.querySelectorAll('dialog')) {
    d.querySelector('[data-close]').onclick = () => d.close();
    if (!('closedBy' in HTMLDialogElement.prototype)) closeOutside(d); // Safari 还不认 closedby
  }
}
