/* B站 给 Toy 用的接口 window.toy。这里用三样：跳到 B站 的页面、把图存进手机相册、问 App 的顶栏底栏盖住了多少；云存档在 cloud.js。
 * 在别处打开没有这些，页面照样能用。说明在 https://www.bilibili.com/toy/publish/sdk */
import { $ } from '../src/dom.js';
import { setSaver } from '../src/export.js';

const tag = $('sdk');
export const ready = new Promise((ok) => { // 接口载入好了。载入不了是 null
  const done = () => ok(window.toy ?? null);
  if (window.toy || tag.done) done(); else { tag.addEventListener('load', done); tag.addEventListener('error', done); }
});

const go = (type, id, extra) => window.toy?.navigate({ type, id, extra }).catch(() => {}); // 只能在点了以后马上叫
export const visitVideo = (id, t) => go('video', id, { t: String(t) });

const album = { // 只有 App 里有。交给 export.js
  async save({ filename, data }) {
    try {
      await window.toy.saveMediaToAlbum({ type: 'image', mimeType: 'image/png', fileName: filename.replace(/[^\w.\-\u4e00-\u9fff]/g, ''), blob: data, hintMsg: '把画好的图存进相册' });
    } catch (x) { throw /denied|cancel/.test(`${x?.type} ${x?.saveReason}`) ? { code: 'declined' } : x; }
  },
};
function leaveRoom({ safeArea }) { // 顶栏、胶囊按钮、底部横条盖住的地方让出来
  for (const side of ['top', 'right', 'bottom', 'left']) document.documentElement.style.setProperty(`--${side}`, `${safeArea?.[side] || 0}px`);
}
const toAlbum = () => { setSaver(album); $('png').textContent = '存进相册'; };
/* 照官方的写法直接读，读到了就是在 App 里。别先问 isSupport：那一下没等到 App 回答，就会当成不支持，字和按钮从此一直被盖住。
 * 不在 App 里会报 unsupported，不用管；别的错是一时没读到，过一会儿再读 */
function readRoom(toy, more = 4) {
  toy.getContainerState().then((now) => { leaveRoom(now); toAlbum(); }, (x) => { if (x?.type !== 'unsupported' && more) setTimeout(readRoom, 800, toy, more - 1); });
}

export async function mountSdk() {
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-space]'); if (b) go('space', b.dataset.space); });
  const toy = await ready;
  if (!toy) return;
  readRoom(toy);
  try { toy.onContainerChange(leaveRoom); } catch {}
  addEventListener('resize', () => readRoom(toy)); // 手机转过来，盖住的地方就变了
  if (await toy.isSupport('saveImageToAlbum').catch(() => false)) toAlbum();
}
