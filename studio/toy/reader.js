/* 稿子在这里只能看，不能打字：给 #src 装上 value，别的组件照旧读它、改它。
 * 点哪一行，画面就走到哪一步。写着视频网址的那一行，点了去看视频。 */
import { $, src } from '../src/dom.js';
import { visitVideo } from './sdk.js';

let text = '';
Object.defineProperty(src, 'value', { get: () => text, set: (v) => { text = v; } });

function markVideos(added) {
  for (const row of added) {
    const [, id, , t] = row.textContent.match(/\/video\/(BV\w{10})(\/\?t=(\d+))?/) ?? [];
    if (id) Object.assign(row.dataset, { video: id, from: t ?? 0 });
  }
}

export function mountReader() {
  const rows = $('hl');
  new MutationObserver((list) => list.forEach((m) => markVideos(m.addedNodes))).observe(rows, { childList: true });
  src.onclick = (e) => {
    const row = e.target.closest('#hl>div');
    if (row?.dataset.video) visitVideo(row.dataset.video, row.dataset.from);
    else if (row) $('gut').children[[...rows.children].indexOf(row)]?.click(); // 和点行号一样
  };
}
