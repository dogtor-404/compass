/* 示例的小图：有描边的画成图，没有描边的画作图线。打包时生成，存在网页里。 */
'use strict';
const Kanon = require('../kanon/checker.js'), outline = require('./outline.js');
const num = (v) => +v.toFixed(4);

module.exports = function thumbnail(id, text, lib) {
  const r = Kanon.check(text, lib);
  if (r.status !== 'pass') console.warn(`注意：示例 ${id} 没有通过检查`);
  const inked = outline(r), q = inked.box ? inked : construction(r);
  const [x, y, w, h] = q.box, long = Math.max(w, h * 1.25), pad = long * 0.04;
  const area = [x - pad, y - pad, w + 2 * pad, h + 2 * pad].map(num).join(' ');
  return `<svg viewBox="${area}" aria-hidden="true">${outline.svg(q, `pic-${id}`, long * (inked.box ? 0.022 : 0.014))}</svg>`;
};

function construction(r) { // 稿子里有名字的圆和直线。直线两头各多画四分之一
  const own = [...new Set(Object.values(r.names))].map((i) => r.objects[i]), circles = own.filter((o) => o.type === 'circle'), lines = own.filter((o) => o.type === 'line');
  const x0 = Math.min(...circles.map((c) => c.x - c.r)), x1 = Math.max(...circles.map((c) => c.x + c.r));
  const y0 = Math.min(...circles.map((c) => -c.y - c.r)), y1 = Math.max(...circles.map((c) => -c.y + c.r));
  const ring = (c) => `M${num(c.x - c.r)} ${num(-c.y)}a${num(c.r)} ${num(c.r)} 0 1 0 ${num(2 * c.r)} 0a${num(c.r)} ${num(c.r)} 0 1 0 ${num(-2 * c.r)} 0Z`;
  const span = (l) => {
    const [A, B] = l.from.map((i) => r.objects[i]), dx = 0.25 * (B.x - A.x), dy = 0.25 * (B.y - A.y);
    return `M${num(A.x - dx)} ${num(-A.y + dy)}L${num(B.x + dx)} ${num(-B.y - dy)}`;
  };
  return { fill: '', open: circles.map(ring).join('') + lines.map(span).join(''), box: [x0, y0, x1 - x0, y1 - y0] };
}
