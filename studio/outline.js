/* 把描边首尾相接，连成可以填色的轮廓。页面的“成图”、导出和示例缩略图共用这一份。
 *
 * outline(r) → { fill, open, box }
 *   fill  能闭合的描边连成的 SVG 路径，按奇偶规则填色：一层实、一层空，孔洞自然留白
 *   open  闭不上的描边，只能描线
 *   box   [左, 上, 宽, 高]，没有描边时是 null
 * outline.svg(q, id, w) → 成图的 SVG 片段，颜色跟随 currentColor，w 是线宽，id 在同一页里不能重复
 * 坐标以 PQ 为 1，y 轴已经翻成屏幕的方向（向下为正）。
 *
 * 一组相连的描边里，只要有一个端点接了奇数笔，就闭不上，这一组只描线、不填色。 */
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
    const rings = [], edges = [], nodes = new Map();

    for (const s of r.strokes) {
      const on = r.objects[s.on];
      if (s.shape === 'circle') {
        const w = { x: on.x - on.r, y: on.y }, e = { x: on.x + on.r, y: on.y }, a = `A${num(on.r)} ${num(on.r)} 0 1 0 `;
        rings.push(`M${at(w)}${a}${at(e)}${a}${at(w)}Z`);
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
    const fill = [...rings], open = [];
    for (const first of edges) {
      if (first.group) continue;
      const group = [first], ends = new Set();
      first.group = group;
      for (const e of group) for (const k of [e.a, e.b]) { ends.add(k); for (const n of nodes.get(k)) if (!n.group) { n.group = group; group.push(n); } }
      const closed = [...ends].every((k) => nodes.get(k).length % 2 === 0);
      for (const start of group) {
        if (start.used) continue;
        start.used = true;
        let d = `M${at(start.A)}${step(start)}`, here = start.b, next;
        while ((closed || here !== start.a) && (next = nodes.get(here).find((e) => !e.used))) { next.used = true; const back = next.a !== here; d += step(next, back); here = back ? next.a : next.b; }
        if (here === start.a) d += 'Z';
        (closed ? fill : open).push(d);
      }
    }
    return { fill: fill.join(''), open: open.join(''), box: r.strokes.length ? [x0, -y1, x1 - x0, y1 - y0] : null };
  }

  outline.svg = (q, id, w) => {
    const path = (d, more) => `<path d="${d}" ${more}/>`, solid = 'fill-rule="evenodd" fill=', line = `fill="none" stroke-width="${num(w)}" stroke-linejoin="round" stroke=`;
    if (!q.fill) return path(q.open, `${line}"currentColor"`);
    if (!q.open) return path(q.fill, `${solid}"currentColor"`);
    // 线落在填色里就反白，落在外面就照常画，两边都看得见
    const [x, y, W, H] = q.box, area = `x="${num(x - w)}" y="${num(y - w)}" width="${num(W + 2 * w)}" height="${num(H + 2 * w)}"`;
    const mask = (n, hole) => `<mask id="${id}${n}" maskUnits="userSpaceOnUse" ${area}><rect ${area} fill="#fff"/>${hole}</mask>`;
    return mask('a', path(q.open, `${line}"#000"`)) + mask('b', path(q.fill, `${solid}"#000"`))
      + path(q.fill, `${solid}"currentColor" mask="url(#${id}a)"`) + path(q.open, `${line}"currentColor" mask="url(#${id}b)"`);
  };
  return outline;
});
