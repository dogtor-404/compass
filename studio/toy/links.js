/* 去 B站 别的页面。普通的链接会被拦住，都由它的接口来跳：
 * 页面上写着 data-space（谁的空间）、data-video 和 data-from（哪个视频、从第几秒看）的，点了就去；
 * 稿子里写着视频网址的那一行，也标上。 */
import { $ } from '../src/dom.js';
import { go } from './sdk.js';

function markVideos(rows) {
  for (const row of rows) {
    const [, id, , t] = row.textContent.match(/\/video\/(BV\w{10})(\/\?t=(\d+))?/) ?? [];
    if (id) Object.assign(row.dataset, { video: id, from: t ?? 0 });
  }
}

export function mountLinks() {
  new MutationObserver((list) => list.forEach((m) => markVideos(m.addedNodes))).observe($('hl'), { childList: true });
  document.addEventListener('click', (e) => {
    const { space, video, from } = e.target.closest('[data-space],[data-video]')?.dataset ?? {};
    if (space) go('space', space); else if (video) go('video', video, { t: from });
  });
}
