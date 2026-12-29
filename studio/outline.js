/* 成图是线稿：把描边首尾相接，连成一条条路径。页面的“成图”、导出和示例小图共用这一份。
 *
 * outline(r) → { d, box }
 *   d    SVG 路径。接得上的描边连成一条，拐角才接得严；回到起点的收口
 *   box  [左, 上, 宽, 高]，没有描边时是 null
 * outline.svg(d, w) → 线稿的 SVG 片段，颜色跟随 currentColor，w 是线宽
 * 坐标以 PQ 为 1，y 轴已经翻成屏幕的方向（向下为正）。
 *
 * 不填色：稿子只写了描哪些边，没写哪一块是实心，填了就是猜。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.outline = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TAU = 2 * Math.PI, num = (v) => String(+v.toFixed(5));

  function outline(r) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const put = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
    const at = (p) => `${num(p.x)} ${num(-p.y)}`, key = (p) => `${p.x.toFixed(7)},${p.y.toFixed(7)}`.replace(/-(0\.0+)(?=,|$)/g, '$1');
    const paths = [], edges = [], nodes = new Map();

    for (const s of r.strokes) {
      const on = r.objects[s.on];
      if (s.shape === 'circle') {
        const w = { x: on.x - on.r, y: on.y }, e = { x: on.x + on.r, y: on.y }, a = `A${num(on.r)} ${num(on.r)} 0 1 0 `;
        paths.push(`M${at(w)}${a}${at(e)}${a}${at(w)}Z`);
        put(on.x - on.r, on.y - on.r); put(on.x + on.r, on.y + on.r);
        continue;
      }
      const [A, B] = s.ends.map((i) => r.objects[i]), edge = { A, B, a: key(A), b: key(B), used: false, big: 0, r: 0 };
      put(A.x, A.y); put(B.x, B.y);
      if (s.shape === 'arc') {
        const from = Math.atan2(A.y - on.y, A.x - on.x), sweep = (Math.atan2(B.y - on.y, B.x - on.x) - from + 2 * TAU) % TAU;
        edge.r = on.r; edge.big = sweep > Math.PI ? 1 : 0;
        for (let q = 0; q < 4; q++) if (((q * TAU) / 4 - from + 2 * TAU) % TAU < sweep) put(on.x + on.r * [1, 0, -1, 0][q], on.y + on.r * [0, 1, 0, -1][q]);
      }
      edges.push(edge);
      for (const k of [edge.a, edge.b]) { if (!nodes.has(k)) nodes.set(k, []); nodes.get(k).push(edge); }
    }

    // 逆时针的弧在屏幕上是 sweep=0，倒着走就是 1
    const step = (e, back) => (e.r ? `A${num(e.r)} ${num(e.r)} 0 ${e.big} ${back ? 1 : 0} ` : 'L') + at(back ? e.A : e.B);
    for (const start of edges) {
      if (start.used) continue;
      start.used = true;
      let d = `M${at(start.A)}${step(start)}`, here = start.b, next;
      while (here !== start.a && (next = nodes.get(here).find((e) => !e.used))) { next.used = true; const back = next.a !== here; d += step(next, back); here = back ? next.a : next.b; }
      paths.push(here === start.a ? `${d}Z` : d);
    }
    return { d: paths.join(''), box: r.strokes.length ? [x0, -y1, x1 - x0, y1 - y0] : null };
  }

  outline.svg = (d, w) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${num(w)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  return outline;
});
