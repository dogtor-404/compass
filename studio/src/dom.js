/* 取元素、转义、本地存储这些到处要用的小工具。 */
export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const app = $('app'), src = $('src'), fig = $('fig');
export const typing = src.matches('textarea');     // 稿子能不能打字。B站 Toy 里只能看，见 ../toy/reader.js
export const narrow = matchMedia('(max-width:760px)'); // 手机：稿子和画面各占一屏

// 拷贝文字，返回成没成。嵌在别的网页里时新接口可能被拦，就用老办法再试一次：选中一段看不见的字，趁浏览器来拿的时候把要的文字给它
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const back = document.activeElement, box = Object.assign(document.createElement('pre'), { textContent: text });
  const give = (e) => { e.clipboardData.setData('text/plain', text); e.preventDefault(); };
  box.style.cssText = 'position:fixed;top:0;opacity:0;-webkit-user-select:text;user-select:text';
  ([...document.querySelectorAll('dialog[open]')].pop() || document.body).append(box); getSelection().selectAllChildren(box);
  addEventListener('copy', give, true);
  try { return document.execCommand('copy'); } catch { return false; } finally { removeEventListener('copy', give, true); getSelection().removeAllRanges(); box.remove(); back?.focus({ preventScroll: true }); }
}

// 有的浏览器不让用本地存储，存不了就算了。store 一直留着；here 只管这一个标签页，关掉就没了
const box = (area) => ({
  get(k) { try { return window[area].getItem(k); } catch { return null; } },
  set(k, v) { try { v === null ? window[area].removeItem(k) : window[area].setItem(k, v); return true; } catch { return false; } }, // 存没存进去
});
export const store = box('localStorage'), here = box('sessionStorage');
