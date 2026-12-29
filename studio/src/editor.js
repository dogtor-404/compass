/* 代码区：高亮、行号、错误和当前行的记号，以及在行和画面之间跳转。
 * 文本框（#src）本身是透明的，看到的字是垫在下面的 #hl，行号在 #gut。 */
import { $, copy, esc, src, store } from './dom.js';
import { doc, now, shown, frames, at, picked } from './state.js';
import { lineOf } from './timeline.js';
import { go, stop } from './player.js';
import { waiting, checkSoon } from './verify.js';
import { turnTo } from './screen.js';
import { settle, adopt, drawName } from './shelf.js';
import { write, untouched } from './mine.js';
import { hint } from './lesson.js';

export const KEYWORDS = new Set(['line', 'circle', 'meet', 'divide', 'dist', 'stroke', 'segment', 'arc', 'assert', 'perp', 'parallel', 'tangent', 'on', 'def', 'return', 'mirror', 'rotate']);

export function highlight(text) { // c 注释，k 关键字，p 大写开头的点名，n 数字
  return text.replace(/(\/\/.*)|([A-Za-z_]\w*)|(\d+)|([^A-Za-z_\d/]+|\/)/g, (all, comment, word, number) => {
    if (comment) return `<i class="c" style="font-style:normal">${esc(comment)}</i>`;
    if (number) return `<i class="n" style="font-style:normal">${number}</i>`;
    if (!word) return esc(all);
    if (KEYWORDS.has(word)) return `<b class="k" style="font-weight:inherit">${word}</b>`;
    return /^[A-Z]/.test(word) ? `<b class="p">${word}</b>` : word;
  });
}

/* ── 每一行 ── */
const rows = [], nos = [];                         // 稿子的每一行；行号
export function setText(text) { src.value = text; src.scrollTop = 0; }

export function syncRows() { // 只动变了的行：开头和结尾没变的都留着
  const next = src.value.split('\n');
  let a = 0, b = 0;
  while (a < rows.length && a < next.length && rows[a].t === next[a]) a++;
  while (b < rows.length - a && b < next.length - a && rows.at(-1 - b).t === next.at(-1 - b)) b++;
  const after = rows[rows.length - b]?.el || null, added = next.slice(a, next.length - b).map(makeRow);
  for (const row of rows.splice(a, rows.length - a - b, ...added)) row.el.remove();
  const bag = document.createDocumentFragment();
  bag.append(...added.map((row) => row.el));
  $('hl').insertBefore(bag, after);
  syncNumbers();
}
function makeRow(t) { // cls：现在的记号；want：该有的记号
  const el = document.createElement('div');
  el.innerHTML = `<span>${highlight(t)}</span>`;
  return { t, el, cls: '', want: '' };
}
function syncNumbers() {
  const gut = $('gut');
  if (!gut.lastElementChild) gut.innerHTML = '<div style="height:60px"></div>'; // 垫在最后，和文本框底部的空白对齐
  while (nos.length > rows.length) nos.pop().el.remove();
  while (nos.length < rows.length) {
    const el = document.createElement('button'), n = nos.length + 1;
    el.tabIndex = -1; el.dataset.line = el.textContent = n; el.title = `看第 ${n} 行`;
    gut.insertBefore(el, gut.lastElementChild);
    nos.push({ el, cls: '' });
  }
}

export function markLines() { // 标出错误行和当前行
  if (now) { // 正在验算时不改记号，它们跟着各自的那一行走
    const bad = new Set(now.problems.map((x) => x.line)), current = shown !== now ? 0 : picked ? lineOf(picked) : frames[at]?.line;
    rows.forEach((row, i) => { row.want = `${bad.has(i + 1) ? 'bad' : ''}${current === i + 1 ? ' now' : ''}`; });
  }
  rows.forEach((row, i) => {
    if (row.cls !== row.want) row.el.className = row.cls = row.want;
    if (nos[i].cls !== row.want) nos[i].el.className = nos[i].cls = row.want;
  });
}

/* ── 滚动和跳转 ── */
const pane = { top: 0, height: 0, line: 24 };      // 滚到哪、多高、一行多高。记下来，播放时就不用每步去量
export function syncScroll() {
  const x = src.scrollLeft;
  pane.top = src.scrollTop;
  $('hl').scrollTop = $('gut').scrollTop = pane.top; $('hl').scrollLeft = x;
}
export function reveal(line) { // 看不见时才滚过去
  if (!line) return;
  const y = (line - 1) * pane.line;
  if (y < pane.top || y > pane.top + pane.height - 3 * pane.line) src.scrollTop = pane.top = Math.max(0, y - pane.height / 3);
}
export function visit(line) { turnTo('code'); reveal(line); } // 到稿子里看这一行

async function copyProblems(b) { // 报错连同那一行原文，一起发回给写稿子的 AI
  const text = now.problems.map(({ line, message, inner }) => `第 ${line} 行　${message}${inner ? `（在 ${inner.fn} 里）` : ''}\n    ${now.lines?.[line - 1] ?? src.value.split('\n')[line - 1] ?? ''}`).join('\n');
  b.textContent = await copy(text) ? '已拷贝' : '没能拷贝';
}

function jump(e) { // 点了行号或错误：画面走到这一行。返回有没有走成
  const b = e.target.closest('[data-line]');
  if (!b) return false;
  const line = +b.dataset.line, i = shown === now ? frames.findLastIndex((f) => f.line === line) : -1;
  stop();
  if (i > 0) go(i);
  reveal(line);
  return i > 0;
}

export function drawReset() { $('reset').hidden = !!doc.mine || src.value === doc.text; } // 自己写的没有原稿可还原

function edited() {
  if (doc.id === 'blank') adopt();
  if (doc.mine) { write(doc, src.value); drawName(); } else store.set(`kanon.${doc.id}`, src.value === doc.text ? null : src.value);
  drawReset(); settle(false); stop(); waiting();
  syncRows(); markLines(); syncScroll(); hint();
  checkSoon();
}

export function pickName() { // 新稿：选中第一行的名字，打字就改掉
  if (!untouched(src.value) || !src.value.startsWith('// ')) return;
  src.focus(); src.setSelectionRange(3, src.value.indexOf('\n'));
}
function pasteWhole(e) { // 新稿还没写，粘贴进来的是一整份稿子：换掉原来那一行，不要插在名字中间
  const text = e.clipboardData?.getData('text/plain');
  if (!text?.includes('\n') || !untouched(src.value)) return;
  e.preventDefault(); src.select();
  if (!document.execCommand('insertText', false, text)) { src.value = text; edited(); } // 前一种能撤销
}

export function mountEditor() {
  src.oninput = edited;
  src.onpaste = pasteWhole;
  src.onclick = () => { if (src.selectionStart === src.selectionEnd && src.selectionEnd <= src.value.indexOf('\n')) pickName(); };
  src.onscroll = syncScroll;
  $('msg').onclick = (e) => { if (e.target.id === 'tellai') copyProblems(e.target); else jump(e); };
  $('gut').onclick = (e) => { if (jump(e)) turnTo('paper'); }; // 点行号，看这一行画了什么
  $('from').onclick = () => visit(shown === now ? frames[at]?.line : 0);
  $('note').onclick = () => visit(now?.problems[0]?.line);
  new ResizeObserver(() => { pane.height = src.clientHeight; pane.line = parseFloat(getComputedStyle(src).lineHeight); }).observe(src);
}
