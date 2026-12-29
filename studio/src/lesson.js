/* 教程：带着把鱼膘形写一遍。每次打开网页都先摆出来，点过“下次不展示”才不再出来；“换一张图”里的鱼膘形就是它。
 *
 * 写到哪一步不另外记，每次都看稿子已经作出了什么，所以改稿、撤销、重新载入都对得上。
 * 名字随用户起，只看作出来的东西对不对。 */
import { $, app, src, store, typing, narrow } from './dom.js';
import { Kanon, LIB, LESSON } from './data.js';
import { doc, now, shown, hand, moveTo } from './state.js';
import { lastStep } from './timeline.js';
import { go, play } from './player.js';
import { turnTo } from './screen.js';
import { insert } from './keys.js';
import { open, lastId, showShelf } from './shelf.js';
import { drawPanel, turnHand } from './hand/hand.js';
import { near } from './hand/aim.js';

let done = 0, all = 5;                             // 写好了几步，一共几步：两个圆、交点、两段弧。动手画少一步，交点自己就有
let task = { code: '' };                           // 现在要做的：title、help，code 要写的那一行，line 要换掉的是第几行，tap 动手画时怎么做，有自己的 help，有的还有 title

const tapping = () => hand || !typing;              // 按动手画的说法来教。不能打字的地方只有这一种

/* ── 看稿子写到哪了 ── */
function result() { // 有写错的行，就只看它前面的
  const text = src.value, r = now ?? Kanon.check(whole(text), LIB), bad = r.problems[0];
  return bad ? Kanon.check(text.split('\n').slice(0, bad.line - 1).join('\n'), LIB) : r;
}
function survey(r) {
  const named = new Set(Object.values(r.names)), name = (o) => r.objects[o.id].name;
  const round = (O, A) => r.objects.filter((o) => o.type === 'circle' && o.from[0] === O && o.from.includes(A) && o.from.every((id) => id < 2));
  const as = round(0, 1), bs = round(1, 0), on = (list, id) => list.some((o) => o.id === id);
  const tips = r.objects.filter((o) => o.type === 'point' && named.has(o.id) && o.from.some((id) => on(as, id)) && o.from.some((id) => on(bs, id)));
  const tops = tips.filter((o) => o.y > 0), lows = tips.filter((o) => o.y < 0);
  const arc = (s, circles, from, to) => s.shape === 'arc' && on(circles, s.on) && on(from, s.ends[0]) && on(to, s.ends[1]);
  const isRight = (s) => arc(s, as, lows, tops), isLeft = (s) => arc(s, bs, tops, lows);
  const right = r.strokes.some(isRight), left = r.strokes.some(isLeft);

  const free = (letters) => [...letters].find((c) => !(c in r.names)) ?? '_';
  const a = as[0] ? name(as[0]) : free('abcdefgh'), b = bs[0] ? name(bs[0]) : free('bacdefgh');
  const C = tops[0] ? name(tops[0]) : free('CEFGHAB'), D = lows[0] ? name(lows[0]) : free('DEFGHAB');
  const P = { x: 0, y: 0 }, Q = { x: 1, y: 0 }, right1 = { x: Math.cos(0.45), y: Math.sin(0.45) }, left1 = { x: 1 - right1.x, y: right1.y };
  const steps = [ // 做好没有；要写的那一行；标题；打字时的说明；动手画时的：选哪个动作、依次点哪里、说明。动手画时没有的就不用做
    [as[0], `${a} = circle(P, Q)`, '针扎在 <b>P</b>，笔尖落在 <b>Q</b>，画一个圆', `照着稿子里的灰字写。${a} 是圆的名字，括号里先写圆心，再写圆经过的点。`,
      { act: 'circle', at: [P, P, Q], help: '点下面的“圆”，圆心点 P，半径点 P 和 Q。' }],
    [bs[0], `${b} = circle(Q, P)`, '针扎在 <b>Q</b>，笔尖落在 <b>P</b>，再画一个圆', '另起一行写。两个圆一样大，各自穿过对方的圆心。',
      { act: 'circle', at: [Q, P, Q], help: '再来一个，圆心点 Q，半径还是 P 到 Q。两个圆一样大，各自穿过对方的圆心。' }],
    [tops[0] && lows[0], `${tops[0] ? '_' : C}, ${lows[0] ? '_' : D} = meet(${a}, ${b})`, '两个圆相交，给两个交点起名字', `交点一次写全：${C} 是上面那个，${D} 是下面那个。`],
    [right, `stroke arc(${a}, ${D}, ${C})`, `沿圆 <b>${a}</b> 描右边的弧，从 <b>${D}</b> 到 <b>${C}</b>`, '圆只是辅助线，描过的才留在成品上。弧都按逆时针走。',
      { act: 'ink', at: [right1], title: '描出右边这段弧', help: '点“描边”，再点右边这段弧。小圈是交点，线一交叉就有。圆只是辅助线，描过的才留在成品上。' }],
    [left, `stroke arc(${b}, ${C}, ${D})`, `沿圆 <b>${b}</b> 描左边的弧，从 <b>${C}</b> 到 <b>${D}</b>`, '还是逆时针走，经过 P，和右边那段合上。',
      { act: 'ink', at: [left1], title: '再描左边这段弧', help: '点左边这段弧，和右边那段合上，就是鱼膘形。' }],
  ];
  const todo = steps.filter(([, , , , tap]) => tap || !tapping()), all = todo.length, next = todo.find(([ok]) => !ok), count = todo.filter(([ok]) => ok).length;
  const wrong = r.strokes.find((s) => !isRight(s) && !isLeft(s));
  if (wrong) return { all, count: Math.min(count, all - 1), ...amiss(wrong, next, on(as, wrong.on) ? steps[3] : steps[4], arc(wrong, [...as, ...bs], tips, tips)) };
  return next ? { all, count, code: next[1], title: next[2], help: next[3], tap: next[4] } : { all, count, code: '' };
}
function amiss({ shape, line }, next, [ok, code], turned) { // 描错了一笔。turned：两头对，方向反了
  if (tapping()) return { line, code: '', title: '这一笔不在鱼膘上', tap: { help: '成品只要中间两段弧。再点它一下就擦掉，或者点右下角的撤销。' } };
  if (!next || ok) return { line, code: '', title: '多描了一笔', help: `第 ${line} 行用不着，删掉它就好。` };
  if (turned) return { line, code, title: '描到外面那一大段了', help: `弧都按逆时针走，把第 ${line} 行的两个点换个次序。` };
  return { line, code, title: shape === 'circle' ? '整个圆都描上了' : '这一笔描错了地方', help: `成品只要中间这一段，第 ${line} 行改成这样。` };
}

/* ── 稿子里的灰字：接下来照着写什么 ── */
function rest(line) { // 照着写的话，这一行还差哪些字，空格多少不管。写的是别的就返回 null
  let i = 0;
  for (const c of line.replace(/\s/g, '')) {
    while (task.code[i] === ' ') i++;
    if (task.code[i++] !== c) return null;
  }
  return / $/.test(line) || !i ? task.code.slice(i).trimStart() : task.code.slice(i);
}
const half = (line) => !!line.trim() && !!rest(line);

export function whole(text) { // 照着灰字还没写完的那一行先不验算，免得每敲一个字都报错
  if (doc !== LESSON) return text;
  const lines = text.split('\n');
  return half(lines.at(-1)) ? lines.slice(0, -1).join('\n') : text;
}
export function hint() {
  if (!typing) return;
  const lines = src.value.split('\n'), last = lines.at(-1), left = rest(last);
  const below = left === null && !task.line && now?.status === 'pass'; // 最后一行写好了，灰字放到下一行
  $('ghost').hidden = doc !== LESSON || (left === null && !below);
  $('ghost').textContent = below ? task.code : ' '.repeat(last.length) + (left ?? '');
  $('ghost').style.setProperty('--line', below ? lines.length : lines.length - 1);
}

/* ── 写和看 ── */
function put(text, from, to) { // 手机上不去点文本框，免得弹出键盘；电脑上走 insert，才能撤销，也能接着写
  src.setSelectionRange(from, to);
  if (!narrow.matches) return insert(text);
  src.setRangeText(text, from, to, 'end'); src.dispatchEvent(new Event('input'));
}
function write() { // 写错的那一行换掉，没写完的写完，不然另起一行
  const lines = src.value.split('\n'), end = src.value.length, last = lines.at(-1), bad = now?.problems[0]?.line ?? task.line;
  if (!bad && last.trim() && !half(last)) return put(`\n${task.code}`, end, end);
  const i = bad ? bad - 1 : lines.length - 1, from = lines.slice(0, i).join('\n').length + (i ? 1 : 0);
  put(task.code, from, from + lines[i].length);
}
function mine() { // 手机上从画面回到稿子，光标放到要写的地方
  const last = src.value.split('\n').at(-1), end = src.value.length;
  if (last.trim() && !half(last) && !task.line) put('\n', end, end);
  turnTo('code'); src.focus(); src.setSelectionRange(src.value.length, src.value.length);
}

const never = () => !!store.get('kanon.nolesson');  // 点过“下次不展示”
export const firstId = () => (never() ? lastId() : LESSON.id); // 打开网页先看哪一份
function toggleNever() { store.set('kanon.nolesson', never() ? null : '1'); draw(); }

const goOn = () => { turnTo('paper'); turnHand(true); };
const BUTTONS = { never: toggleNever, skip: () => open(lastId()), mine, write, hand: goOn, shelf: showShelf, blank: () => open('blank'), again: () => $('reset').click() };
function draw() {
  const over = done === all, row = (html) => `<div class="row">${html}</div>`;
  $('nth').textContent = over ? '教程：画一个鱼膘形' : `教程 ${done + 1} / ${all}　画一个鱼膘形`;
  $('lesson').querySelector('[data-do=skip]').hidden = over;
  $('lesson').querySelector('[data-do=never]').ariaPressed = never();
  $('task').innerHTML = over
    ? '<h2>鱼膘形画好了</h2><p>按播放键从头看一遍。点图上任何一笔，能看到它是哪一行画的。</p>'
    : `<h2>${(tapping() && task.tap.title) || task.title}</h2><p>${tapping() ? task.tap.help : task.help}</p>`;
  $('todo').innerHTML = over ? `<button data-do="shelf" class="main">挑一张图</button><button data-do="blank">自己画一张</button><button data-do="again">再来一遍</button>`
    : !typing ? (hand ? '' : '<button data-do="hand" class="main">接着画</button>')
    : task.code ? `<code>${task.code}</code><button data-do="mine">我来写</button><button data-do="write">替我写</button>` : '';
}

function look() { task = survey(result()); done = task.count; all = task.all; } // 看看写到了第几步
export function openLesson() { // 换了稿子：是教程就摆出来
  $('lesson').hidden = doc !== LESSON; app.classList.toggle('taught', doc === LESSON);
  if (doc === LESSON) { look(); draw(); }
  hint();
}
export function redrawLesson() { if (doc === LESSON) { look(); draw(); drawPanel(); } } // 换成动手画，或者换回来
export function nextTap(act, said) { // 动手画时接下来该点哪里。act：现在选了哪个动作；said：已经点了哪几个。返回 { act 换成哪个动作, undo 该退一步, rest 图上还差哪几处 }
  if (doc !== LESSON || done === all || !now || !task.tap) return null;
  if (!task.tap.act) return { undo: true };
  if (act !== task.tap.act) return { act: task.tap.act };
  const rest = [...task.tap.at];                   // 第一个要点对，后面的先点哪个都行
  for (const [i, p] of said.entries()) {
    const k = rest.findIndex((q, j) => near(p, q) && (i || !j));
    if (k < 0) return { undo: true };
    rest.splice(k, 1);
  }
  return { rest };
}
export function coach() { // 验算完了：多写好一步，就把这一步画出来看
  if (doc !== LESSON) return;
  const before = done;
  look(); draw(); hint();
  if (done === all) store.set(`kanon.${doc.id}`, null); // 写完的不留，下次从头写
  if (done <= before || shown !== now) return;
  turnTo('paper');
  if (done < all) return go(lastStep());
  moveTo(lastStep() - 1, 1); play();               // 画完最后一笔，接着收掉辅助线
}

export function mountLesson() {
  $('aim').innerHTML = LESSON.pic;
  $('lesson').onclick = (e) => BUTTONS[e.target.dataset.do]?.();
}
