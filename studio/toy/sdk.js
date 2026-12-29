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

export async function mountSdk() {
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-space]'); if (b) go('space', b.dataset.space); });
  const toy = await ready, can = (name) => toy.isSupport(name).catch(() => false);
  if (!toy) return;
  if (await can('onContainerChange')) toy.onContainerChange(leaveRoom);
  if (await can('saveImageToAlbum')) { setSaver(album); $('png').textContent = '存进相册'; }
}
