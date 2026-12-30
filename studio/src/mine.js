/* 我的：自己新建的稿子，连同照着画的图，都存在这个浏览器里，在“换一张图”那一页单独一组。
 *
 * kanon.mine 是目录 [{ id, time }]，新的在前；稿子存在 kanon.<id>，图存在 kanon.<id>.pic。
 * 空白稿一动笔就在这里另存一份，所以新建多少次都不会盖掉原来的。 */
import { esc, store } from './dom.js';
import { BLANK } from './data.js';

const STARTS = [BLANK.text, '// 从 P、Q 两个点开始\n']; // 新稿一打开就有的那一行，后一句是以前的
export const untouched = (text) => ['', ...STARTS].some((s) => s.trim() === (text ?? '').trim()); // 还什么都没写

let list = null;                                   // 每份 { id, time, text 稿子, url 图, lost 没存进去 }
export function mine() { // 存着的全部，排成和示例一样的样子
  list ??= load();
  return list.map(asDoc);
}
export function refresh() { // 存着的换过了（Toy 的云存档到了）：重新看一遍有哪几份。原来就有的还是那几个对象，手上打开着的不会断
  list = load().map((one) => Object.assign(list?.find((old) => old.id === one.id) ?? {}, one));
}
function load() {
  let kept = [];
  try { kept = JSON.parse(store.get('kanon.mine')) || []; } catch {}
  const all = kept.map(({ id, time }) => ({ id, time, text: store.get(`kanon.${id}`), url: store.get(`kanon.${id}.pic`) }));
  const old = store.get('kanon.blank');            // 以前空白稿只有一份，写过的搬进来
  if (!untouched(old)) {
    const one = { id: 'my-0', time: Date.now(), text: old, url: null };
    all.unshift(one);
    if (store.set('kanon.my-0', old) && index(all)) store.set('kanon.blank', null);
  }
  return all;
}
function keep(one) { // 存一份，连目录和图。没存进去的，以后每次改稿、删掉别的，都再试一次
  one.lost = !(index(list) && (!one.url || store.set(`kanon.${one.id}.pic`, one.url)) && (one.text === null || store.set(`kanon.${one.id}`, one.text)));
}
const index = (all) => store.set('kanon.mine', JSON.stringify(all.map(({ id, time }) => ({ id, time }))));

const docs = new Map();                            // 同一份总是同一个对象
function asDoc(one) {
  if (!docs.has(one.id)) {
    docs.set(one.id, {
      id: one.id, group: '我的', mine: one, text: BLANK.text,
      get title() { return titleOf(one); },
      get pic() { return one.url ? `<img src="${esc(one.url)}" alt="">` : BLANK.pic; },
      get ref() { return one.url ? { url: one.url, own: true } : undefined; },
    });
  }
  return docs.get(one.id);
}
let fit = () => true;                              // 这句话能不能拿来当名字，见 ../toy/words.js
export function setFit(f) { fit = f; }
function titleOf({ text, time }) { // 稿子开头那句注释就是名字，没改就用新建的时间
  const first = STARTS.reduce((s, line) => s.replace(line, ''), text || '').trimStart().match(/^\/\/[\s─—=-]*(.+)/)?.[1] ?? '', name = first.split(/[：:，,。]/)[0].trim(), t = new Date(time);
  return name && fit(first) ? name.slice(0, 16) : `${t.getMonth() + 1} 月 ${t.getDate()} 日 ${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}`;
}

export function create(url = null) { // 新建一份。url：照着画的图
  mine();
  const time = Date.now(), one = { id: `my-${time.toString(36)}`, time, text: null, url };
  list.unshift(one);
  keep(one);
  return asDoc(one);
}
export function givePicture(d, url) { d.mine.url = url; keep(d.mine); }
export function write(d, text) {
  d.mine.text = text;
  if (d.mine.lost || !store.set(`kanon.${d.id}`, text)) keep(d.mine);
}
export function discard(d) {
  list = list.filter((one) => one !== d.mine); docs.delete(d.id);
  store.set(`kanon.${d.id}`, null); store.set(`kanon.${d.id}.pic`, null); index(list);
  list.filter((one) => one.lost).forEach(keep);
}
export const isEmpty = (d) => !d.mine.url && untouched(d.mine.text); // 没放图也没写东西
