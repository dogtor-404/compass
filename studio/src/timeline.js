/* 时间轴：把检查器的结果排成一步一步，并写出每一步的说明。
 * 默认稿子里的一行是一帧，展开后库函数里的每一步都单独是一帧。
 * 画面只由“第几帧”和“这一帧画到几成”决定，播放、拖动、回退都用它。
 * 页面上写的步数不是第几帧，是到这一帧为止一共作了几步（count）：函数、对称、旋转都拆开算，断言不算，和检查器报的一样。 */
import { esc } from './dom.js';
import { shown, frames, deep, aux, ref } from './state.js';

export const COPY = { mirror: '对称', rotate: '旋转' };
export const FADE = 280;                           // 明暗变化用多少毫秒
export const LEAVE = 360;                          // 库函数里面的线画完后，用多少毫秒消失

// 最后一步作图。有描边时它后面还有一帧成图
export const lastStep = (list = frames) => list.length - (list.at(-1)?.final ? 2 : 1);
export const works = (steps) => steps.filter((s) => s.op !== 'assert').length; // 算几步
export const nameOf = (id) => shown.objects[id].name;
export const codeAt = (line) => (shown.lines[line - 1] || '').replace(/\/\/.*/, '').trim();

export function lineOf(thing) { // 搬来的一笔追到原来那一笔所在的行
  if (thing.k === undefined) return frames[shown.born[thing.id]]?.line;
  const s = shown.strokes[thing.k];
  return s.of !== undefined ? s.inner.line : s.line;
}

/* 每一帧：line 稿子第几行，inner 在哪个库函数里，copy 是不是对称或旋转搬来的，steps 检查器的步骤，
 * made 作出了什么，uses 用到了什么，passing 库函数里面画一遍就消失的东西，strokes 描了哪几笔，
 * parts 动画分几小段，count 到这里一共作了几步，final 是不是成图 */
const blankFrame = (line, inner) => ({ line, inner, copy: '', steps: [], made: new Set(), uses: new Set(), passing: new Set(), all: [], strokes: [], parts: [] });
const given = (r, f) => (r.lines[f.line - 1] || '').replace(/\/\/.*/, '').match(/[A-Za-z]\w*/g).slice(1); // 块开头括号里的名字

/* 在一条线上量出来的点，留个小刻度就够了，和纸上一样 */
const MEASURES = new Set(['divide', 'midpoint', 'translate_at']);
/* 等分里面要画十几条线，放出来太抢眼：没展开时不放，只让刻度出现 */
const hushed = (r, s, deep) => !deep && s.inner?.fn === 'divide' && !s.made.some((id) => r.own.has(id));

/* 顺便在 r 上记下：own 稿子里有名字的东西；born、strokeAt 每样东西在第几步作出、描出；tick 哪些点是刻度，刻在哪条线上；
 * whole 铺出全部辅助线时画哪些：连库函数、对称和旋转里面的都算，只有等分里面的不画，太占地方，留刻度就够了 */
export function build(r, deep) {
  r.own = new Set(Object.values(r.names));
  r.born = []; r.strokeAt = []; r.tick = []; r.mid = null;
  const list = collect(r, deep);
  if (r.strokes.length) list.push({ ...blankFrame(0), final: true });
  let count = 0;
  list.forEach((f, i) => {
    f.uses = new Set(f.copy ? given(r, f).map((n) => r.names[n]).filter((id) => id !== undefined) : f.all.filter((id) => !f.made.has(id)));
    f.count = count += works(f.steps);
    f.made.forEach((id) => { r.born[id] = i; });
    if (!deep && !f.copy) f.passing = new Set(f.steps.flatMap((s) => (s.inner && !hushed(r, s, deep) ? s.made : [])).filter((id) => !r.own.has(id)));
    f.strokes.forEach((k) => { r.strokeAt[k] = i; });
    setTimes(r, f);
  });
  const parting = new Set(r.steps.flatMap((s) => (hushed(r, s, false) ? s.made : [])));
  r.parted = parting.size > 0;
  r.whole = new Set(r.objects.map((ob) => ob.id).filter((id) => !parting.has(id)));
  r.light = 0.42 * Math.min(1, Math.sqrt(150 / r.objects.filter((ob) => ob.type !== 'point' && r.whole.has(ob.id)).length)); // 线多就画淡些
  for (const s of r.steps) {
    if (!MEASURES.has(s.inner?.fn)) continue;
    for (const id of s.made) if (r.own.has(id) && r.objects[id].type === 'point') r.tick[id] = r.objects[id].from.find((x) => r.objects[x].type === 'line');
  }
  return list;
}

function collect(r, deep) { // 把检查器的步骤归到各自的那一步里
  const list = [blankFrame(0)];
  list[0].made = new Set([0, 1]);                  // 白纸上的 P、Q
  let stroke = 0;
  for (const s of r.steps) {
    let f = list.at(-1);
    if (f.line !== s.line || (deep && s.inner)) {
      list.push(f = blankFrame(s.line, s.inner));
      if (!deep && COPY[s.inner?.fn]) f.copy = s.inner.fn;
    }
    f.steps.push(s);
    s.made.forEach((id) => f.made.add(id));
    const part = { made: s.made, stroke: -1 };
    if (s.op === 'stroke') f.strokes.push(part.stroke = stroke++);
    if (part.stroke >= 0 || (s.made.length && !f.copy && !hushed(r, s, deep))) f.parts.push(part);
    const named = s.op === 'assert' && !s.inner
      ? (s.text.match(/[A-Za-z]\w*/g) || []).map((n) => r.names[n]).filter((id) => id !== undefined)
      : s.uses;
    f.all.push(...named);
  }
  return list;
}

function setTimes(r, f) { // 一行里有好几步时错开画：每一小段从 from 毫秒画到 to 毫秒
  const n = f.parts.length, quick = f.parts.every((x) => x.stroke < 0 && x.made.every((id) => r.objects[id].type === 'point'));
  const total = !n ? 0 : quick ? 320 : 600 + Math.min(f.passing.size ? 600 : 900, 90 * (n - 1));
  const each = n < 2 ? total : Math.min(total, Math.max(280, (total / n) * 1.5));
  f.parts.forEach((x, i) => { x.from = n < 2 ? 0 : ((total - each) * i) / (n - 1); x.to = x.from + each; });
  f.leave = total;                                        // passing 从这时开始消失
  f.draw = f.final ? 1000 : Math.max(total + (f.passing.size ? LEAVE : 0), FADE); // 画多久
  f.dur = f.final ? 1400 : Math.max(1000, f.draw + 400);  // 连停顿一共多久
}

/* ── 每一步的说明（HTML） ── */
export function describe(f) {
  if (f.final) return aux ? `一共用了 ${shown.stats.lines} 条直线、${shown.stats.circles} 个圆${shown.parted ? '，等分里面的没画出来' : ''}` : '收掉辅助线，剩下的就是线稿';
  if (!f.line) return ref ? '照着这张图，从 <b>P</b>、<b>Q</b> 两个点开始' : '一张白纸，上面有 <b>P</b>、<b>Q</b> 两个点';
  if (f.copy) return describeCopy(f);
  if (f.steps.length > 1 || (f.inner && !deep)) return describeCall(f);
  return describeStep(f);
}

const bold = (id) => `<b>${esc(nameOf(id))}</b>`;
const boldAll = (ids) => (ids.length > 5 ? `${bold(ids[0])}、${bold(ids[1])} … ${bold(ids.at(-1))} 共 ${ids.length} 个` : ids.map(bold).join('、'));

function describeCopy(f) {
  const [x, ...rest] = given(shown, f).map(esc), n = f.strokes.length;
  const how = f.copy === 'mirror' ? `沿 <b>${x}</b> 对称` : `绕 <b>${x}</b> 转满一圈，每次把 ${rest[0]} 转到 ${rest[1]}`;
  return how + (n ? `，描出另外 ${n} 笔` : '，没有新的描边');
}
function describeCall(f) {
  const own = [...f.made].filter((id) => shown.own.has(id)), n = works(f.steps);
  return `用 ${esc(f.steps[0].inner?.fn || '')} 作出 ${boldAll(own)}，里面有 ${n} 步`;
}
function describeStep(f) {
  const s = f.steps[0], u = s.uses.map((id) => esc(nameOf(id)));
  const where = f.inner ? `${COPY[f.inner.fn] || esc(f.inner.fn)}：` : '';
  if (s.op === 'line') return `${where}过 ${u[0]}、${u[1]} 画直线 ${boldAll(s.made)}`;
  if (s.op === 'circle') {
    const how = u.length === 3 ? `圆心 ${u[0]}，张开到 ${u[1]}${u[2]} 那么宽` : `针扎在 ${u[0]}，笔尖落在 ${u[1]}`;
    return `${where}${how}，画圆 ${boldAll(s.made)}`;
  }
  if (s.op === 'meet') return `${where}${u[0]} 和 ${u[1]} 相交，得到 ${boldAll(s.made)}`;
  if (s.op === 'assert') return `${where}验算 ${esc(s.text)}：${s.ok ? '<b class="ok">成立</b>' : '<b>不成立</b>'}`;
  const { shape } = shown.strokes[f.strokes[0]];
  if (shape === 'circle') return `描出整个圆 ${u[0]}`;
  return shape === 'arc' ? `沿圆 ${u[0]}，从 ${u[1]} 逆时针描到 ${u[2]}` : `沿直线 ${u[0]}，从 ${u[1]} 描到 ${u[2]}`;
}
