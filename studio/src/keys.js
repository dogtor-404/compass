/* 代码区下面那排按钮：点一下加一步，名字和参数先替用户填好。 */
import { $, src } from './dom.js';
import { now, shown } from './state.js';
import { KEYWORDS } from './editor.js';

const SYMBOLS = ['(', ')', ',', '=', '_', 'dist('];  // 手机键盘上不好找的符号
const STEPS = {
  圆: (n) => `${n.newLine()} = circle(${n.circle})`,
  直线: (n) => `${n.newLine()} = line(${n.line})`,
  交点: (n) => `${n.newPoint()}, ${n.newPoint()} = meet(${n.x}, ${n.y})`,
  描弧: (n) => `stroke arc(${n.y}, ${n.A}, ${n.B})`,
  描线段: (n) => `stroke segment(${n.y}, ${n.A}, ${n.B})`,
  对称: (n) => `mirror(${n.axis}) {\n  \n}`,
  旋转: (n) => `rotate(P, ${n.A === 'P' ? 'Q' : n.A}, ${n.B}) {\n  \n}`,
  中点: (n) => `${n.newPoint()} = midpoint(P, Q)`,
  中垂线: (n) => `${n.newLine()} = bisector(P, Q)`,
  三等分: (n) => `${n.newPoint()}, ${n.newPoint()} = divide(P, Q, 3)`,
  镜像: (n) => `${n.newPoint()} = reflect(P, Q, ${n.B})`,
  验算: () => 'assert dist(P, Q) == 1',
};

/* 新名字挑没用过的；参数先用最近作出来的线和点，点一下多半就能成立；已经写过的圆、直线换一个 */
function suggest() {
  const used = new Set(src.value.replace(/\/\/.*/g, '').match(/[A-Za-z]\w*/g) || []);
  const unusedName = (letters) => {
    for (let n = 0; ; n++) for (const c of letters) {
      const x = n ? c + n : c;
      if (!used.has(x) && !KEYWORDS.has(x)) { used.add(x); return x; }
    }
  };
  const known = now || shown, have = Object.keys(known?.names || {}), text = src.value.replace(/\s/g, '');
  const curves = have.filter((n) => /^[a-z]/.test(n)), points = have.filter((n) => /^[A-Z]/.test(n));
  const pairs = [[points.at(-2), points.at(-1)], [points.at(-1), 'P'], [points.at(-1), 'Q']];
  const unusedPair = (fn, list) => (list.find(([a, b]) => a && b && a !== b && !text.includes(`${fn}(${a},${b})`)) || list[0]).join(', ');
  return {
    newLine: () => unusedName('abcdefghijklmnrstuvwxyz'), newPoint: () => unusedName('ABCDEFGHIJKLMNRSTUVWXYZ'),
    x: curves.at(-2) || 'a', y: curves.at(-1) || 'b', A: points.at(-2) || 'P', B: points.at(-1) || 'Q',
    axis: have.filter((n) => known.objects[known.names[n]]?.type === 'line').at(-1) || 'l',
    circle: unusedPair('circle', [['P', 'Q'], ['Q', 'P'], ...pairs]), line: unusedPair('line', [['P', 'Q'], ...pairs]),
  };
}

export function insert(text, from, to) { // 走 insertText，撤销才有效。from、to：插入后选中哪一段
  src.focus();
  if (!document.execCommand?.('insertText', false, text)) {
    src.setRangeText(text, src.selectionStart, src.selectionEnd, 'end');
    src.dispatchEvent(new Event('input'));
  }
  if (from !== undefined) src.setSelectionRange(from, to);
}
function addStep(name) { // 加在光标所在行的下面；这一行是空的就写在这一行
  const v = src.value, p = src.selectionEnd, start = v.lastIndexOf('\n', p - 1) + 1, end = v.indexOf('\n', p) < 0 ? v.length : v.indexOf('\n', p);
  const line = v.slice(start, end), empty = !line.trim(), opens = /\{\s*$/.test(line.replace(/\/\/.*/, ''));
  const pad = empty ? line : line.match(/^\s*/)[0] + (opens ? '  ' : ''); // 在块里加一步时跟着缩进
  const text = (empty ? '' : `\n${pad}`) + STEPS[name](suggest()).replace(/\n/g, `\n${pad}`);
  src.setSelectionRange(end, end);
  insert(text, end + text.indexOf('(') + 1, end + text.lastIndexOf(')')); // 选中括号里的参数，接着就能改
}

export function mountKeys() {
  $('keys').innerHTML = SYMBOLS.map((s) => `<button class="sym" data-sym="${s}">${s}</button>`).join('')
    + Object.keys(STEPS).map((k) => `<button data-add="${k}">${k}</button>`).join('');
  $('keys').onpointerdown = (e) => { if (document.activeElement === src) e.preventDefault(); }; // 点按钮时不收起键盘
  $('keys').onclick = (e) => {
    const { sym, add } = e.target.dataset;
    if (sym) insert(sym); else if (add) addStep(add);
  };
}
