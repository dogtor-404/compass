/* 点选图形后的卡片：它是什么、写在稿子第几行、由什么作出来。 */
import { $, esc } from './dom.js';
import { shown, now, picked } from './state.js';
import { COPY, nameOf, lineOf, codeAt } from './timeline.js';
import { visit } from './editor.js';
import { select } from './player.js';

export function drawCard() {
  $('card').hidden = !picked;
  if (!picked) return;
  const line = lineOf(picked), copied = shown.strokes[picked.k]?.of !== undefined;
  const { title, why, kin } = picked.k !== undefined ? aboutStroke(shown.strokes[picked.k]) : aboutObject(shown.objects[picked.id]);
  const source = line ? `<button class="src" data-go="${line}">第 ${line} 行　${esc(codeAt(line))}</button>` : '';
  const chips = [...new Set(kin)].map((id) => `<button data-id="${id}">${esc(nameOf(id))}</button>`).join('');
  const first = copied ? `<button data-k="${firstOf(picked.k)}">原来那一笔</button>` : '';
  $('card').innerHTML = `<button class="x" aria-label="关闭">×</button><h2>${esc(title)}</h2>${source}<p>${esc(why)}</p><div class="kin">${chips}${first}</div>`;
}

function aboutObject(ob) {
  const kind = { point: '点', line: '直线', circle: '圆' }[ob.type], kin = ob.from;
  return { title: `${kind} ${ob.name}`, why: kin.length ? `由 ${kin.map(nameOf).join('、')} 作出` : '白纸上自带的点', kin };
}
function aboutStroke(s) {
  const on = shown.objects[s.on], round = on.type === 'circle';
  const title = s.shape === 'segment' ? `线段 ${s.ends.map(nameOf).join('')}` : s.shape === 'arc' ? `弧，从 ${nameOf(s.ends[0])} 到 ${nameOf(s.ends[1])}` : `圆 ${on.name}`;
  const where = round ? `在圆 ${on.name} 上，圆心是 ${nameOf(on.from[0])}` : `在直线 ${on.name} 上`;
  const why = s.of !== undefined ? `从这一笔${COPY[s.inner.fn]}过来的（第 ${s.line} 行的 ${s.inner.fn}），${where}` : where;
  return { title, why, kin: [s.on, ...(round ? [on.from[0]] : []), ...s.ends] };
}
function firstOf(k) { // 对称、旋转可以套着用，一直追到最初那一笔
  while (shown.strokes[k].of !== undefined) k = shown.strokes[k].of;
  return k;
}

export function mountCard() {
  $('card').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const { go, id, k } = b.dataset;
    if (go) visit(shown === now ? +go : 0);
    else select(id ? { id: +id } : k ? { k: +k } : null);
  };
}
