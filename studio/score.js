/* 边缘相似度：作图的描边和参考图的边缘有多吻合。
 *
 * 两边各算一次，误差不超过容差就算对上：
 *   hit    描边有多少落在参考图的边缘上（多画、画歪会拉低）
 *   cover  参考图的边缘有多少被描边画到（漏画会拉低）
 *   score  两者的调和平均，哪一边低都上不去
 * 容差是图案对角线的 0.75%，和 MATLAB 的 bfscore、伯克利边缘评测的默认比例一样。
 * 那两处按整张图的对角线算；这里按图案自己的对角线算，图案四周留白多少不影响分数，也更严。
 *
 * 参考图的边缘只看颜色变化：先轻微模糊，再找变化最陡的地方，太弱的和零星的小点不算。
 * 图里图案以外的东西（文字、水印、背景花纹）也有边缘，会拉低 cover。
 * 所有坐标以像素为单位，点用 [x0, y0, x1, y1, …] 表示。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Score = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TOLERANCE = 0.0075;

  // 参考图的边缘：rgba 是像素数据，返回每个像素是不是边缘（0 / 1）
  function edges(rgba, w, h) {
    const n = w * h, g = new Float32Array(n), dir = new Uint8Array(n), v = new Float32Array(n), row = new Float32Array(n), b = new Float32Array(n), gx = new Float32Array(n), gy = new Float32Array(n);
    const near = (len, by) => Int32Array.from({ length: len }, (_, i) => Math.max(0, Math.min(len - 1, i + by))), [L2, L, R, R2] = [-2, -1, 1, 2].map((d) => near(w, d)), [U2, U, D, D2] = [-2, -1, 1, 2].map((d) => near(h, d));
    for (let c = 0; c < 3; c++) { // 三个颜色分开看，取变化最大的那个，亮度一样、颜色不同的边也找得到
      for (let i = 0; i < n; i++) v[i] = rgba[i * 4 + c];
      for (let y = 0; y < h; y++) for (let m = y * w, x = 0; x < w; x++) row[m + x] = (v[m + L2[x]] + v[m + R2[x]] + 4 * (v[m + L[x]] + v[m + R[x]]) + 6 * v[m + x]) / 16;
      for (let y = 0; y < h; y++) for (let m = y * w, p = U2[y] * w, q = U[y] * w, s = D[y] * w, t = D2[y] * w, x = 0; x < w; x++) b[m + x] = (row[p + x] + row[t + x] + 4 * (row[q + x] + row[s + x]) + 6 * row[m + x]) / 16;
      for (let y = 0; y < h; y++) for (let m = y * w, p = U[y] * w, s = D[y] * w, x = 0; x < w; x++) {
        const l = L[x], r = R[x], ul = b[p + l], ur = b[p + r], dl = b[s + l], dr = b[s + r], dx = (ur + 2 * b[m + r] + dr - ul - 2 * b[m + l] - dl) / 4, dy = (dl + 2 * b[s + x] + dr - ul - 2 * b[p + x] - ur) / 4, e = dx * dx + dy * dy;
        if (e > g[m + x]) { g[m + x] = e; gx[m + x] = dx; gy[m + x] = dy; }
      }
    }
    let peak = 0;
    for (let i = 0; i < n; i++) {
      const e = g[i] = Math.sqrt(g[i]), a = Math.abs(gx[i]), d = Math.abs(gy[i]);
      if (e > peak) peak = e;
      dir[i] = d < 0.4142 * a ? 0 : a < 0.4142 * d ? 2 : gx[i] * gy[i] > 0 ? 1 : 3;
    }
    const high = Math.min(30, peak * 0.4), low = high * 0.4, step = [1, w + 1, w, w - 1], out = new Uint8Array(n);
    if (peak < 4) return out; // 一片纯色
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { // 只留最陡的一条线
      const i = y * w + x, s = step[dir[i]];
      if (g[i] >= low && g[i] > g[i - s] && g[i] >= g[i + s]) out[i] = g[i] >= high ? 2 : 1;
    }
    const small = 0.012 * Math.max(w, h), stack = [], group = [];
    for (let i = 0; i < n; i++) { // 弱的要连着强的才算，连起来太短的不算
      if (out[i] !== 2) continue;
      stack.push(i); out[i] = 3; group.length = 0;
      while (stack.length) {
        const j = stack.pop();
        group.push(j);
        for (const s of [1, -1, w, -w, w + 1, w - 1, 1 - w, -1 - w]) if (out[j + s] === 1 || out[j + s] === 2) { out[j + s] = 3; stack.push(j + s); }
      }
      if (group.length < small) for (const j of group) out[j] = 0;
    }
    for (let i = 0; i < n; i++) out[i] = out[i] === 3 ? 1 : 0;
    return out;
  }

  // 每个像素离最近的边缘有多远（准确的直线距离，Felzenszwalb 和 Huttenlocher 的做法）
  function distance(mask, w, h) {
    const d = new Float32Array(w * h), m = Math.max(w, h), f = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
    for (let i = 0; i < d.length; i++) d[i] = mask[i] ? 0 : 1e12;
    const pass = (from, step, len) => {
      for (let i = 0; i < len; i++) f[i] = d[from + i * step];
      let k = 0;
      v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
      for (let q = 1; q < len; q++) {
        let s;
        while ((s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * (q - v[k]))) <= z[k]) k--;
        v[++k] = q; z[k] = s; z[k + 1] = Infinity;
      }
      k = 0;
      for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; d[from + q * step] = (q - v[k]) ** 2 + f[v[k]]; }
    };
    for (let x = 0; x < w; x++) pass(x, w, h);
    for (let y = 0; y < h; y++) pass(y * w, 1, w);
    for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(d[i]);
    return d;
  }

  // 准备好一张参考图，之后可以反复打分
  function reference(rgba, w, h) {
    const mask = edges(rgba, w, h), at = [];
    mask.forEach((v, i) => { if (v) at.push(i); });
    return { w, h, at: Int32Array.from(at), far: distance(mask, w, h), parts: parts(at, w, h) };
  }

  /* 图案可能只是图上的一部分，旁边还有标题、水印、边框。把挨得近的边缘归成一块，列出图案可能是哪几块：
   * 全部；某一大块连同它框住的；去掉某一大块剩下的；只要大块。每种记下重心和平均远近 */
  function parts(at, w, h) {
    const cell = Math.max(4, Math.round(Math.max(w, h) / 40)), cols = Math.ceil(w / cell), id = new Map(), all = [];
    const where = (i) => Math.floor(Math.floor(i / w) / cell) * cols + Math.floor((i % w) / cell);
    for (const i of at) id.set(where(i), -1);
    for (const k of id.keys()) {
      if (id.get(k) >= 0) continue;
      const stack = [k], n = all.length;
      id.set(k, n);
      while (stack.length) {
        const c = stack.pop(), x = c % cols;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = c + dy * cols + dx; if (x + dx >= 0 && x + dx < cols && id.get(j) === -1) { id.set(j, n); stack.push(j); } }
      }
      all.push({ n: 0, x: 0, y: 0, q: 0, x0: w, y0: h, x1: 0, y1: 0 });
    }
    for (const i of at) { const a = all[id.get(where(i))], x = i % w, y = Math.floor(i / w); a.n++; a.x += x; a.y += y; a.q += x * x + y * y; a.x0 = Math.min(a.x0, x); a.x1 = Math.max(a.x1, x); a.y0 = Math.min(a.y0, y); a.y1 = Math.max(a.y1, y); }
    const big = [...all].sort((a, b) => b.n - a.n).slice(0, 6).filter((a) => a.n > 0.03 * at.length), out = [];
    const add = (list) => {
      const n = list.reduce((t, a) => t + a.n, 0);
      if (!n) return;
      const x = list.reduce((t, a) => t + a.x, 0) / n, y = list.reduce((t, a) => t + a.y, 0) / n, r = Math.sqrt(Math.max(0, list.reduce((t, a) => t + a.q, 0) / n - x * x - y * y));
      if (r > 2 && !out.some((o) => Math.hypot(o.x - x, o.y - y) < 0.02 * r && Math.abs(o.r / r - 1) < 0.02)) out.push({ x, y, r, list: new Set(list), some: [] });
    };
    add(all);
    for (const a of big) add(all.filter((b) => b.x0 >= a.x0 && b.x1 <= a.x1 && b.y0 >= a.y0 && b.y1 <= a.y1));
    for (const a of big) { add(all.filter((b) => b !== a)); add(all.filter((b) => b !== a && b.x0 >= a.x0 && b.x1 <= a.x1 && b.y0 >= a.y0 && b.y1 <= a.y1)); }
    add(big);
    for (const o of out) { // 取九百来个点
      const mine = at.filter((i) => o.list.has(all[id.get(where(i))])), each = Math.max(1, Math.floor(mine.length / 900));
      for (let i = 0; i < mine.length; i += each) o.some.push(mine[i] % w, Math.floor(mine[i] / w));
      delete o.list;
    }
    return out;
  }

  function size(pts) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); }
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, d: Math.hypot(x1 - x0, y1 - y0) };
  }

  // pts 是描边上均匀取的点，间隔不超过 1 像素
  function rate(ref, pts) {
    const { w, h, at, far } = ref, tol = size(pts).d * TOLERANCE, mine = new Uint8Array(w * h), n = pts.length / 2;
    if (!n || !at.length) return { score: 0, hit: 0, cover: 0, tol };
    let on = 0, seen = 0;
    for (let i = 0; i < pts.length; i += 2) {
      const x = Math.round(pts[i]), y = Math.round(pts[i + 1]);
      if (x < 0 || y < 0 || x >= w || y >= h) continue; // 画到图外面的算没对上
      const j = y * w + x;
      mine[j] = 1;
      if (far[j] <= tol) on++;
    }
    if (on) { const back = distance(mine, w, h); for (const i of at) if (back[i] <= tol) seen++; }
    const hit = on / n, cover = seen / at.length;
    return { score: hit + cover ? (2 * hit * cover) / (hit + cover) : 0, hit, cover, tol };
  }

  function middle(n, get) { // 重心，和离重心的平均远近；图案怎么转，这两样都不变
    let x = 0, y = 0, r = 0;
    for (let i = 0; i < n; i++) { const p = get(i); x += p[0] / n; y += p[1] / n; }
    for (let i = 0; i < n; i++) { const p = get(i); r += ((p[0] - x) ** 2 + (p[1] - y) ** 2) / n; }
    return { x, y, r: Math.sqrt(r) };
  }

  /* 自动贴合：只移动、转动、等比缩放，让描边和参考图的边缘互相尽量贴近，图形本身不变形。
   * 先从现在的位置出发细调。贴不上就把描边和边缘（整张图，或者其中几块）的重心、大小对齐，每 5 度试一个方向，挑最像的几个再细调。
   * lean 是图形现在歪了多少（弧度）。差不多一样像的几个方向，选离正放最近的；不够像的时候就正着放，不硬凑角度。
   * keep：原来的位置是可信的，描边还都落在边缘上就不另找。
   * 返回 { x, y, turn, zoom, cx, cy } 和贴合后的得分：绕 (cx, cy) 转、缩放，再移动 (x, y)。 */
  function fit(ref, pts, lean = 0, keep = false) {
    const { w, h, at, far } = ref, n = pts.length / 2, box = size(pts), D = box.d, m = middle(n, (i) => [pts[2 * i], pts[2 * i + 1]]);
    if (!n || !at.length || !m.r) return { x: 0, y: 0, turn: 0, zoom: 1, cx: m.x, cy: m.y, ...rate(ref, pts) };
    // 描边也做一张“离最近的描边有多远”的图，固定在图形自己身上，这样参考图的边缘反过来量也只要查表
    const q = 700 / D, W = Math.ceil(1.4 * D * q) + 2, half = W / 2, own = new Uint8Array(W * W);
    for (let i = 0; i < pts.length; i += 2) own[Math.round((pts[i + 1] - box.y) * q + half) * W + Math.round((pts[i] - box.x) * q + half)] = 1;
    const back = distance(own, W, W), mine = [], every = Math.max(1, Math.floor(n / 900)), whole = ref.parts[0]?.some || [], tol = D * TOLERANCE;
    for (let i = 0; i < n; i += every) mine.push(pts[2 * i] - m.x, pts[2 * i + 1] - m.y);
    const look = (map, w, h, X, Y, far) => { // 四个像素之间取平均，挪一点点也有变化
      const x = Math.floor(X), y = Math.floor(Y), u = X - x, v = Y - y, j = y * w + x;
      return x < 0 || y < 0 || x >= w - 1 || y >= h - 1 ? far : (map[j] * (1 - u) + map[j + 1] * u) * (1 - v) + (map[j + w] * (1 - u) + map[j + w + 1] * u) * v;
    };
    const unit = D / 2; // 角度和缩放也换算成像素，四个量的步子一样大
    // 两个方向各量一遍：描边离边缘多远，边缘离描边多远。theirs 是拿来比的那几块边缘
    const each = ([x, y, a, s], theirs, cap, skip, one, two) => {
      const k = Math.exp(s / unit), cos = Math.cos(a / unit), sin = Math.sin(a / unit);
      for (let i = 0; i < mine.length; i += 2 * skip) one(Math.min(cap, look(far, w, h, m.x + x + (mine[i] * cos - mine[i + 1] * sin) * k, m.y + y + (mine[i] * sin + mine[i + 1] * cos) * k, cap)));
      for (let i = 0; i < theirs.length; i += 2 * skip) {
        const X = (theirs[i] - m.x - x) / k, Y = (theirs[i + 1] - m.y - y) / k;
        two(Math.min(cap, (look(back, W, W, (X * cos + Y * sin + m.x - box.x) * q + half, (Y * cos - X * sin + m.y - box.y) * q + half, (cap * q) / k) * k) / q));
      }
    };
    const cost = (at, theirs, cap, skip) => { let a = 0, b = 0; each(at, theirs, cap, skip, (d) => { a += d * d; }, (d) => { b += d * d; }); return a / mine.length + b / theirs.length; };
    const guess = (at) => { let a = 0, b = 0; each(at, whole, 9 * tol, 2, (d) => { if (d < 2 * tol) a += 4; }, (d) => { if (d < 2 * tol) b += 4; }); a /= mine.length; b /= whole.length; return a + b ? (2 * a * a * b) / (a + b) : 0; }; // 粗略的得分乘以 hit，不用重做距离图
    const tilt = (a) => Math.abs(((((lean + a) / Math.PI + 1) % 2) + 2) % 2 - 1); // 0 是正放，1 是倒过来
    const settle = (best, theirs, reaches, end, skip, flat) => { // flat：只移动、缩放，不转
      for (const reach of reaches) { // 先放眼远处找大致位置，再只看近处细调，免得被图案以外的边缘带偏
        const cap = D * reach;
        let low = cost(best, theirs, cap, skip);
        for (let step = cap / 2; step > end; step /= 2) for (let again = true, t = 0; again && t < 40; t++) {
          again = false;
          for (let i = 0; i < 4; i++) if (i !== 2 || !flat) for (const s of [step, -step]) {
            const next = best.slice(); next[i] += s;
            const v = cost(next, theirs, cap, skip);
            if (v < low) { low = v; best = next; again = true; break; }
          }
        }
      }
      return best;
    };
    const done = (b) => {
      const out = { x: b[0], y: b[1], turn: b[2] / unit, zoom: Math.exp(b[3] / unit), cx: m.x, cy: m.y };
      return { ...out, ...rate(ref, move(out, pts)) };
    };
    const here = done(settle([0, 0, 0, 0], whole, [0.18, 0.05], 0.03, 1));
    if ((here.score > 0.9 && tilt(here.turn) < 0.1) || (keep && here.hit > 0.95)) return here; // 已经贴上，也基本正着
    const up = -lean * unit, ends = [];
    const close = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.1 * D && Math.abs(a[3] - b[3]) < 0.1 * unit && Math.abs(Math.sin((a[2] - b[2]) / unit / 2)) < 0.1;
    for (const e of ref.parts) { // 每种猜法挑最有希望的 4 个方向粗调
      const starts = [], tried = [];
      for (let deg = 0; deg < 360; deg += 5) for (const wide of [-0.08, 0, 0.08]) {
        const from = [e.x - m.x, e.y - m.y, up + (deg * Math.PI / 180) * unit, (Math.log(e.r / m.r) + wide) * unit];
        starts.push([cost(from, e.some, D * Math.exp(from[3] / unit) * 0.05, 6) * (1 + tilt(from[2] / unit)), from]);
      }
      starts.sort((a, b) => a[0] - b[0]);
      for (const [, from] of starts) {
        if (tried.length === 4) break;
        if (tried.some((t) => close(t, from))) continue; // 相邻的细调后是同一个位置
        tried.push(from);
        const b = settle(from, e.some, [0.05], 1, 5);
        ends.push([guess(b) - 0.05 * tilt(b[2] / unit), b, e.some]);
      }
    }
    ends.sort((a, b) => b[0] - a[0]);
    const worth = (f) => f.score * f.hit - 0.05 * tilt(f.turn); // 描边几乎全落在边缘上的更可信，哪怕图上还有许多别的东西
    const pick = (list) => list.sort((a, b) => worth(b) - worth(a))[0];
    const best = pick(ends.slice(0, 3).map(([, b, some]) => done(settle(b, some, [0.02], 0.03, 1))).concat(here));
    if (best.score >= 0.5 || best.hit >= 0.9) return best;
    return pick([[0, 0, up, 0], ...ref.parts.slice(0, 2).map((e) => [e.x - m.x, e.y - m.y, up, Math.log(e.r / m.r) * unit])].map((b) => done(settle(b, whole, [0.18, 0.05], 0.03, 1, true))));
  }
  function move(f, pts) {
    const cos = Math.cos(f.turn) * f.zoom, sin = Math.sin(f.turn) * f.zoom, out = new Float64Array(pts.length);
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i] - f.cx, y = pts[i + 1] - f.cy;
      out[i] = f.cx + f.x + x * cos - y * sin; out[i + 1] = f.cy + f.y + x * sin + y * cos;
    }
    return out;
  }

  return { reference, rate, fit, move, edges, distance, TOLERANCE };
});
