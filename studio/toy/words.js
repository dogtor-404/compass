/* 打的字先过 B站 的检测（toy.checkInputSafety）：没过的不画、不存上云，在那一行报错。
 *
 * 只查用户自己写的字，也就是注释和三个字以上的名字。示例和作图库里本来就有的、查过的不再查，所以大多数改动用不着问。
 * 次数有限，正在打字时不查，写完了才查：离开文本框、粘贴进来、打开以前写的，还有存上云之前（cloud.js）。 */
import { src } from '../src/dom.js';
import { DOCS, LIB } from '../src/data.js';
import { KEYWORDS } from '../src/names.js';
import { check, setRefusal } from '../src/verify.js';
import { setFit } from '../src/mine.js';
import { drawName } from '../src/shelf.js';
import { ready } from './sdk.js';

const MOST = 16384, REST = 20_000;                 // 一次最多查多少字节；没查成，歇多久再问
const fine = new Set(KEYWORDS), bad = new Set();   // 能用的，不让用的

function news(text) { // 还不知道能不能用的词 → 在第几行。不让用的也算在里面
  const found = new Map();
  text.split('\n').forEach((line, i) => {
    for (const [, note, name] of line.matchAll(/\/\/(.*)|(\w{3,}|[^\x00-\x7f]+)/g)) {
      const word = (note ?? name).trim();
      if (word && !fine.has(word) && !found.has(word)) found.set(word, i + 1);
    }
  });
  return found;
}
export function trust(text) { for (const word of news(text).keys()) fine.add(word); }
export function verdict(text) { // 能不能用。还有没查过的是 undefined
  const words = [...news(text).keys()];
  return words.some((word) => bad.has(word)) ? false : words.length ? undefined : true;
}

/* ── 查 ── */
let turn = Promise.resolve(), quiet = 0;           // 一次一次地查；quiet：在这之前先别问
export function look(text) { // 把没查过的查一遍，找出一个不让用的就停。没查成会报错
  return (turn = turn.catch(() => {}).then(() => ask([...news(text).keys()].filter((word) => !bad.has(word)))));
}
async function ask(words) { // 一起查，返回是不是都能用。没过的、太长的，对半分开再查，直到找出是哪一个
  if (!words.length) return true;
  if (Date.now() < quiet) throw new Error('刚才没查成');
  const text = words.join('\n'), long = new Blob([text]).size > MOST, toy = await ready;
  let status = 'rejected';
  try { if (!long) ({ status } = await toy.checkInputSafety({ text, scene: 'kanon' })); } catch { status = ''; }
  if (status === 'ok') { for (const word of words) fine.add(word); return true; }
  if (status !== 'rejected') { quiet = Date.now() + REST; throw new Error('没查成'); }
  if (words.length === 1) { bad.add(text); return false; }
  const half = words.length >> 1;
  return await ask(words.slice(0, half)) && ask(words.slice(half));
}

/* ── 用在页面上 ── */
async function done() { // 写完了。有不让用的，重新验算一遍，报错就写出来了
  await look(src.value).catch(() => {});
  if (verdict(src.value) === false) { check(); drawName(); }
}
function refusal() { // 给 verify.js：现在这份里不让用的那一行
  const found = news(src.value);
  for (const [word, line] of found) if (bad.has(word)) return { line, message: '这里有 B站 不让用的字，换个说法' };
  if (found.size && document.activeElement !== src) done();
  return null;
}

export function mountWords() {
  for (const { text } of [...DOCS, ...LIB]) trust(text);
  setRefusal(refusal);
  setFit((name) => ![...bad].some((word) => word.includes(name.trim())));
  src.addEventListener('blur', done);
  src.addEventListener('paste', () => setTimeout(done)); // 等它贴进去
}
