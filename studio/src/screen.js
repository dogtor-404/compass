/* 整个页面的布局：两屏切换、弹出键盘时让位、画面上的提示条、对话框的关闭。 */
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

export function note(text, good = false) { $('note').textContent = text; $('note').hidden = !text; $('note').classList.toggle('good', good); } // 画面上的提示条，空的就收起来。good：是好消息，不是出了问题

let tall = visualViewport.height;                  // 没弹出键盘时多高
function makeRoom() { // 手机弹出键盘时，只留图和稿子
  const coarse = matchMedia('(pointer:coarse)').matches, typing = coarse && document.activeElement === src;
  let { height } = visualViewport;
  if (!typing) tall = height;
  else if (window !== window.top && narrow.matches && height > tall * 0.8) height = tall * 0.55; // 嵌在别的网页里，浏览器多半不说键盘多高，就按手机上常见的高度估
  if (coarse) app.style.setProperty('--vh', `${height}px`);
  app.classList.toggle('typing', typing);
}

export function popUp(d, e) { // 打开一个对话框。手指、鼠标点开的不亮焦点框，键盘打开的才亮
  d.showModal();
  const b = document.activeElement;
  if (e.detail && d.contains(b)) { b.blur(); b.focus({ focusVisible: false }); }
}
function closeOutside(d) { // 点对话框外面就关上
  d.addEventListener('click', (e) => {
    const b = d.getBoundingClientRect();
    if (e.target === d && (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)) d.close();
  });
}

export function mountScreen() {
  $('tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) turnTo(b.dataset.view); };
  visualViewport.addEventListener('resize', makeRoom);
  src.addEventListener('focus', makeRoom); src.addEventListener('blur', makeRoom);
  for (const d of document.querySelectorAll('dialog')) {
    d.querySelector('[data-close]').onclick = () => d.close();
    if (!('closedBy' in HTMLDialogElement.prototype)) closeOutside(d); // Safari 还不认 closedby
  }
}
