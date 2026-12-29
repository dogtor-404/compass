/* 时间轴：把检查器的结果排成一步一步，并写出每一步的说明。
 * 默认稿子里的一行是一步，展开后库函数里的每一步都单独看。
 * 画面只由“第几步”和“这一步画到几成”决定，播放、拖动、回退都用它。 */
import { esc } from './dom.js';
import { shown, frames, deep } from './state.js';
import { finished } from './canvas/geometry.js';

export const COPY = { mirror: '对称', rotate: '旋转' };
export const FADE = 280;                           // 明暗变化用多少毫秒
export const LEAVE = 360;                          // 库函数里面的线画完后，用多少毫秒消失

// 最后一步作图。有描边时它后面还有一帧成图
export const lastStep = (list = frames) => list.length - (list.at(-1)?.final ? 2 : 1);
export const nameOf = (id) => shown.objects[id].name;
export const codeAt = (line) => (shown.lines[line - 1] || '').replace(/\/\/.*/, '').trim();

export function lineOf(thing) { // 搬来的一笔追到原来那一笔所在的行
  if (thing.k === undefined) return frames[shown.born[thing.id]]?.line;
  const s = shown.strokes[thing.k];
  return s.of !== undefined ? s.inner.line : s.line;
}

/* 每一步：line 稿子第几行，inner 在哪个库函数里，copy 是不是对称或旋转搬来的，steps 检查器的步骤，
 * made 作出了什么，uses 用到了什么，passing 库函数里面画一遍就消失的东西，strokes 描了哪几笔，
 * parts 动画分几小段，keep 见 keepUntilInked，final 是不是成图 */
const blankFrame = (line, inner) => ({ line, inner, copy: '', steps: [], made: new Set(), uses: new Set(), passing: new Set(), all: [], strokes: [], parts: [], keep: null });
const given = (r, f) => (r.lines[f.line - 1] || '').replace(/\/\/.*/, '').match(/[A-Za-z]\w*/g).slice(1); // 块开头括号里的名字

/* 顺便在 r 上记下：own 稿子里有名字的东西；born、strokeAt 每样东西在第几步作出、描出；needs 在哪几步用到 */
export function build(r, deep) {
  r.own = new Set(Object.values(r.names));
  r.born = []; r.needs = r.objects.map(() => []); r.strokeAt = []; r.mid = null;
  const list = collect(r, deep);
  if (r.strokes.length) list.push({ ...blankFrame(0), final: true });
  list.forEach((f, i) => {
    f.uses = new Set(f.copy ? given(r, f).map((n) => r.names[n]).filter((id) => id !== undefined) : f.all.filter((id) => !f.made.has(id)));
    f.made.forEach((id) => { r.born[id] = i; });
    f.uses.forEach((id) => r.needs[id].push(i));
    if (!deep && !f.copy) f.passing = new Set(f.steps.flatMap((s) => (s.inner ? s.made : [])).filter((id) => !r.own.has(id)));
    f.strokes.forEach((k) => { r.strokeAt[k] = i; });
    setTimes(r, f);
  });
  keepUntilInked(r, list);
  return list;
}

/* 描边把稿子分成一段一段，每段从上一次描完到这一次描完，同一段的 keep 是同一个 Set。
 * 里面是直接决定这次描边的线和圆：描边所在的，和交出描边端点的。它们留到描完才收。
 * 最后一次描完以后没有下一段了，keep 是 null。 */
function keepUntilInked(r, list) {
  let keep = null, inking = false;                 // 从后往前走。inking：正在连着的一串描边里，中间可以夹着验算和搬来的几笔
  for (const f of list.toReversed()) {
    if (f.strokes.length && !f.copy) {
      if (!inking) { keep = new Set(); inking = true; }
      for (const s of f.strokes.map((k) => r.strokes[k])) {
        for (const id of [s.on, ...s.ends.flatMap((end) => r.objects[end].from)]) if (r.own.has(id) && r.objects[id].type !== 'point') keep.add(id);
      }
    } else if (f.made.size && !f.copy) inking = false;
    f.keep = keep;
  }
  r.most = Math.max(1, ...list.map((f) => f.keep?.size || 0)); // 一段里最多留几条，留得越多画得越淡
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
    if (part.stroke >= 0 || (s.made.length && !f.copy)) f.parts.push(part);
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
  if (f.final) return describeFinal();
  if (!f.line) return '一张白纸，上面有 <b>P</b>、<b>Q</b> 两个点';
  if (f.copy) return describeCopy(f);
  if (f.steps.length > 1 || (f.inner && !deep)) return describeCall(f);
  return describeStep(f);
}

const bold = (id) => `<b>${esc(nameOf(id))}</b>`;
const boldAll = (ids) => (ids.length > 5 ? `${bold(ids[0])}、${bold(ids[1])} … ${bold(ids.at(-1))} 共 ${ids.length} 个` : ids.map(bold).join('、'));

function describeFinal() {
  const { fill, open } = finished();
  if (!fill) return '收掉辅助线，只留描边';
  return open ? '收掉辅助线，闭合的轮廓填上色，没闭合的留作线' : '收掉辅助线，把闭合的轮廓填上色';
}
function describeCopy(f) {
  const [x, ...rest] = given(shown, f).map(esc), n = f.strokes.length;
  const how = f.copy === 'mirror' ? `沿 <b>${x}</b> 对称` : `绕 <b>${x}</b> 转满一圈，每次把 ${rest[0]} 转到 ${rest[1]}`;
  return how + (n ? `，描出另外 ${n} 笔` : '，没有新的描边');
}
function describeCall(f) {
  const own = [...f.made].filter((id) => shown.own.has(id)), n = f.steps.filter((x) => x.op !== 'assert').length;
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
