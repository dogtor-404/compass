/* 取元素、转义、本地存储这些到处要用的小工具。 */
export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const app = $('app'), src = $('src'), fig = $('fig');
export const narrow = matchMedia('(max-width:760px)'); // 手机：稿子和画面各占一屏

// 有的浏览器不让用本地存储，存不了就算了
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} },
};
