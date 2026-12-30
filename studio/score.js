/* 像不像：作图和参考图比。先自动对齐（fit），再从两方面看，都照实说。
 *
 * 一、重合多少（overlap）。描边把画面隔成一块一块，和参考图上的一块一块叠起来比：
 *     重合的面积 ÷ 两边合起来的面积，也就是常说的 IoU。底色不算，图案里不同颜色的几块要各自对上。
 *     这个数最接近人觉得像不像（Csurka 等，BMVC 2013：14 个人给 48 张图排名，和面积的相关度高过和轮廓的）。
 *     但它看不出局部画歪，也有算不了的时候：轮廓没闭合，原图是细线稿，原图底色不是一种颜色。
 * 二、线条偏了多少（rate），写在旁边。描边上每一点离参考图最近的边缘有多远，参考图边缘上每一点离最近的描边有多远。
 *     mean 平均偏多少，most 最多偏多少，都是占图案对角线的比例；
 *     离得超过 2% 的不算画歪，算多画（extra）或漏画（missed），给出各占多少，和连着最长的一段有多长（spill、gap）。
 *     score、hit、cover 把距离按比例折成分数（重合满分，差到 2% 零分），只用来挑贴合的位置，不给人看。
 *
 * 标准有两个。
 * 通过（lack 是空的）：给自己动手画的人看，页面上只说这一个。该画的都画到了，没有多画，每条线离原图不超过 2%，就算通过，比例差一点不要紧。
 *     不拿重合多少来卡：线条细的图案，每条边只差 1%，重合就掉到五六十。
 * 达标（good）：示例和让 AI 推的图用。重合 95% 以上（参考图算不了重合的，只看线条；轮廓没闭合的不算达标），线条平均偏差不超过 0.5%，多画、漏画都不超过 5%。
 *
 * 报出来的数字不设“差一点也算对”的容差。伯克利边缘评测留 0.75%，是因为人手描的标准答案自己有误差，这里的参考图是准的。
 *
 * 参考图的边缘只看颜色变化：先轻微模糊，再找变化最陡的地方，位置量到一个像素以内；太弱的和零星的小点不算。
 * 参考图上的细线条（宽不到长边的 1%），一条线有两条边，描边画在正中也算重合；它没有多少面积，不参加面积重叠。
 * 图里图案以外的东西（文字、水印、背景花纹）也算进去，会拉低结果。
 * 所有坐标以像素为单位，点用 [x0, y0, x1, y1, …] 表示。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Score = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const FULL = 0.02;       // 差到图案对角线的这么多就是零分
  const LINE = 0.01;       // 比图的长边的这么多还细，算细线条
  const ROUGH = 0.0075;    // 自动贴合时找大致位置用的容差，不影响得分

  // 参考图的边缘：rgba 是像素数据。at 是哪些像素，spot 是每一处的准确位置和朝向 [x, y, nx, ny, …]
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
    if (peak < 4) return { at: new Int32Array(0), spot: new Float32Array(0) }; // 一片纯色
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
    const at = [];
    for (let i = 0; i < n; i++) if (out[i] === 3) at.push(i);
    const spot = new Float32Array(4 * at.length);
    at.forEach((i, k) => { // 最陡的地方常在两个像素之间：往前、往后各看一个像素，用抛物线估出来
      const x = i % w, y = (i - x) / w, m = g[i], nx = gx[i] / m, ny = gy[i] / m;
      const look = (X, Y) => { const a = Math.min(w - 2, Math.floor(X)), b = Math.min(h - 2, Math.floor(Y)), u = X - a, v = Y - b, j = b * w + a; return (g[j] * (1 - u) + g[j + 1] * u) * (1 - v) + (g[j + w] * (1 - u) + g[j + w + 1] * u) * v; };
      const l = look(x - nx, y - ny), r = look(x + nx, y + ny), bend = l - 2 * m + r, o = bend < 0 ? Math.max(-0.7, Math.min(0.7, (l - r) / (2 * bend))) : 0;
      spot.set([x + o * nx, y + o * ny, nx, ny], 4 * k);
    });
    return { at: Int32Array.from(at), spot };
  }

  // 每个像素离最近的边缘有多远（准确的直线距离，Felzenszwalb 和 Huttenlocher 的做法）。给了 who，就记下最近的是哪个像素
  function distance(mask, w, h, who = new Int32Array(w * h)) {
    const d = new Float32Array(w * h), m = Math.max(w, h), f = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1), from1 = new Int32Array(m);
    for (let i = 0; i < d.length; i++) { d[i] = mask[i] ? 0 : 1e12; who[i] = i; }
    const pass = (from, step, len) => {
      for (let i = 0; i < len; i++) { f[i] = d[from + i * step]; from1[i] = who[from + i * step]; }
      let k = 0;
      v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
      for (let q = 1; q < len; q++) {
        let s;
        while ((s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * (q - v[k]))) <= z[k]) k--;
        v[++k] = q; z[k] = s; z[k + 1] = Infinity;
      }
      k = 0;
      for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; d[from + q * step] = (q - v[k]) ** 2 + f[v[k]]; who[from + q * step] = from1[v[k]]; }
    };
    for (let x = 0; x < w; x++) pass(x, w, h);
    for (let y = 0; y < h; y++) pass(y * w, 1, w);
    for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(d[i]);
    return d;
  }

  // 准备好一张参考图，之后可以反复打分
  function reference(rgba, w, h) {
    const { at, spot } = edges(rgba, w, h), { mid, has } = middles(at, spot, w, h), mask = new Uint8Array(w * h);
    at.forEach((i, k) => { mask[has[k] ? Math.round(mid[4 * k + 1]) * w + Math.round(mid[4 * k]) : i] = 1; }); // 贴合的时候，细线条只看正中
    const aim = [];
    mask.forEach((v, i) => { if (v) aim.push(i); });
    return { w, h, at, spot, mid, has, near: nearest(spot, w, h), nearMid: has.some(Boolean) && nearest(mid, w, h, has), blocks: blocks(rgba, w, h, at, spot, mid, has), aim: Int32Array.from(aim), far: distance(mask, w, h), parts: parts(aim, w, h) };
  }

  // 细线条有两条边：挨得近、朝向相反的配成一对，记下正中的位置
  function middles(at, spot, w, h) {
    const id = new Int32Array(w * h).fill(-1), widest = LINE * Math.max(w, h), mid = new Float32Array(spot.length), has = new Uint8Array(at.length);
    at.forEach((i, k) => { id[i] = k; });
    for (let k = 0; k < at.length; k++) {
      const x = spot[4 * k], y = spot[4 * k + 1], nx = spot[4 * k + 2], ny = spot[4 * k + 3];
      for (let t = 1.5; t <= widest + 1 && !has[k]; t += 0.5) for (const s of [t, -t]) {
        const X = Math.round(x + s * nx), Y = Math.round(y + s * ny);
        if (X < 1 || Y < 0 || X >= w - 1 || Y >= h) continue;
        const o = [0, 1, -1].map((e) => id[Y * w + X + e]).find((o) => o >= 0 && nx * spot[4 * o + 2] + ny * spot[4 * o + 3] < -0.95);
        if (o === undefined) continue;
        const d = (spot[4 * o] - x) * nx + (spot[4 * o + 1] - y) * ny;
        if (Math.abs(d) > widest) continue;
        mid.set([x + (d / 2) * nx, y + (d / 2) * ny, nx, ny], 4 * k); has[k] = 1;
        break;
      }
    }
    return { mid, has };
  }

  // 一批位置准确的点（spot，has 说哪些有效），返回：任意一点离它们连成的边缘有多远
  function nearest(spot, w, h, has) {
    const id = new Int32Array(w * h).fill(-1), who = new Int32Array(w * h);
    for (let k = 0; k < spot.length / 4; k++) if (!has || has[k]) id[Math.round(spot[4 * k + 1]) * w + Math.round(spot[4 * k])] = k;
    distance(id.map((k) => (k < 0 ? 0 : 1)), w, h, who);
    return around(id, who, w, h, (k, x, y) => { // 边缘在这一处按直线看，顺着边缘错开一点不算远
      const u = x - spot[4 * k], v = y - spot[4 * k + 1], nx = spot[4 * k + 2], ny = spot[4 * k + 3];
      return Math.hypot(u * nx + v * ny, Math.max(0, Math.abs(u * ny - v * nx) - 0.8));
    });
  }
  function around(id, who, w, h, gap) { // 先查最近的是哪个像素，再在它周围一圈里比出准确的距离
    return (x, y) => {
      const j = who[Math.max(0, Math.min(h - 1, Math.round(y))) * w + Math.max(0, Math.min(w - 1, Math.round(x)))], jx = j % w, jy = (j - jx) / w;
      let low = Infinity;
      for (let b = Math.max(0, jy - 1); b <= Math.min(h - 1, jy + 1); b++) for (let a = Math.max(0, jx - 1); a <= Math.min(w - 1, jx + 1); a++) {
        const k = id[b * w + a];
        if (k >= 0) low = Math.min(low, gap(k, x, y));
      }
      return low;
    };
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

  // 描边连成的线，返回：任意一点离它有多远
  function along(pts, w, h) {
    const n = pts.length / 2, id = new Int32Array(w * h).fill(-1), who = new Int32Array(w * h);
    let on = false;
    for (let i = 0; i < n; i++) { const X = Math.round(pts[2 * i]), Y = Math.round(pts[2 * i + 1]); if (X >= 0 && Y >= 0 && X < w && Y < h) { id[Y * w + X] = i; on = true; } }
    if (!on) return () => Infinity;
    distance(id.map((i) => (i < 0 ? 0 : 1)), w, h, who);
    return around(id, who, w, h, (i, x, y) => { // 离前后两小段描边有多远
      let low = Math.hypot(x - pts[2 * i], y - pts[2 * i + 1]);
      for (const o of [i - 1, i + 1]) if (o >= 0 && o < n) {
        const a = pts[2 * o] - pts[2 * i], b = pts[2 * o + 1] - pts[2 * i + 1], l = a * a + b * b;
        if (!l || l > 4) continue; // 隔得远的是另一笔
        const t = Math.max(0, Math.min(1, ((x - pts[2 * i]) * a + (y - pts[2 * i + 1]) * b) / l));
        low = Math.min(low, Math.hypot(x - pts[2 * i] - t * a, y - pts[2 * i + 1] - t * b));
      }
      return low;
    });
  }

  // 打分。pts 是描边上均匀取的点，间隔不超过 1 像素
  function rate(ref, pts) {
    const { w, h, at, spot, mid, has, near, nearMid } = ref, n = pts.length / 2, D = size(pts).d, full = FULL * D;
    if (!n || !at.length) return { score: 0, hit: 0, cover: 0, mean: 0, most: 0, extra: n ? 1 : 0, missed: at.length ? 1 : 0, spill: 0, gap: 0 };
    const one = new Float64Array(n), two = new Float64Array(at.length), mine = along(pts, w, h);
    for (let i = 0; i < n; i++) {
      const x = pts[2 * i], y = pts[2 * i + 1], X = Math.round(x), Y = Math.round(y);
      one[i] = X < 0 || Y < 0 || X >= w || Y >= h ? Infinity : Math.min(near(x, y), nearMid ? nearMid(x, y) : Infinity); // 画到图外面的算多画
    }
    for (let k = 0; k < at.length; k++) two[k] = Math.min(mine(spot[4 * k], spot[4 * k + 1]), has[k] ? mine(mid[4 * k], mid[4 * k + 1]) : Infinity);
    const sum = (list) => {
      let got = 0, all = 0, count = 0, most = 0;
      for (const d of list) if (d < full) { got += 1 - d / full; all += d; count++; if (d > most) most = d; }
      return { share: got / list.length, mean: count ? all / count : 0, most, lost: 1 - count / list.length };
    };
    const a = sum(one), b = sum(two), hit = a.share, cover = b.share;
    let spill = 0, gap = 0;
    for (let i = 1, run = 0; i < n; i++) { // 描边是一点挨一点取的，顺着数
      const step = Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]);
      run = one[i] < full || step > 2 ? 0 : run + step;
      spill = Math.max(spill, run);
    }
    const left = new Uint8Array(w * h), stack = [];
    at.forEach((i, k) => { left[i] = two[k] < full ? 0 : 1; });
    for (const i of at) { // 参考图的边缘是一个个像素，挨着的归成一段，数有多少个
      if (!left[i]) continue;
      let run = 0;
      stack.push(i); left[i] = 0;
      while (stack.length) {
        const j = stack.pop();
        run++;
        for (const s of [1, -1, w, -w, w + 1, w - 1, 1 - w, -1 - w]) if (left[j + s]) { left[j + s] = 0; stack.push(j + s); }
      }
      gap = Math.max(gap, run);
    }
    return { score: hit + cover ? (2 * hit * cover) / (hit + cover) : 0, hit, cover, mean: (a.mean + b.mean) / 2 / D, most: Math.max(a.most, b.most) / D, extra: a.lost, missed: b.lost, spill: spill / D, gap: gap / D };
  }

  // 贴合时比较哪个位置更好：在容差以内的有多少。算得快，只用来挑位置
  function rough(ref, pts) {
    const { w, h, aim: at, far } = ref, tol = size(pts).d * ROUGH, mine = new Uint8Array(w * h), n = pts.length / 2;
    if (!n || !at.length) return { score: 0, hit: 0, cover: 0 };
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
    return { score: hit + cover ? (2 * hit * cover) / (hit + cover) : 0, hit, cover };
  }

  /* 参考图分成一块一块。先认底色：图边上最多的那种颜色；离底色远的是图案。图案里面再按边缘隔开，颜色不同的是不同的块。
   * at 是每个像素属于哪一块：0 底色，1、2、3… 图案的各块，-1 是细线条，不参加比较。认不出来就只有 why */
  function blocks(rgba, w, h, at, spot, mid, has) {
    const n = w * h, bins = new Map(), rim = [], d = new Float32Array(n);
    for (let x = 0; x < w; x++) rim.push(x, (h - 1) * w + x);
    for (let y = 1; y < h - 1; y++) rim.push(y * w, y * w + w - 1);
    for (const i of rim) { const k = (rgba[4 * i] >> 4) * 256 + (rgba[4 * i + 1] >> 4) * 16 + (rgba[4 * i + 2] >> 4), b = bins.get(k) || [0, 0, 0, 0]; b[0]++; for (let c = 0; c < 3; c++) b[c + 1] += rgba[4 * i + c]; bins.set(k, b); }
    const top = [...bins.values()].sort((a, b) => b[0] - a[0])[0], paper = [1, 2, 3].map((c) => top[c] / top[0]), count = new Uint32Array(443);
    for (let i = 0; i < n; i++) { d[i] = Math.hypot(rgba[4 * i] - paper[0], rgba[4 * i + 1] - paper[1], rgba[4 * i + 2] - paper[2]); count[Math.floor(d[i])]++; }
    let far = 442;
    for (let left = 0.01 * n; far > 0 && (left -= count[far]) > 0;) far--;
    const apart = Math.max(12, Math.min(40, far / 3)); // 和底色差这么多才算图案
    if (rim.filter((i) => d[i] < apart).length < 0.7 * rim.length) return { why: '原图的底色不是一种颜色' };
    // 边上的像素是半深不浅的：和附近最深的比，过半才算图案，这样分界正好在颜色变化的正中
    const deep = spread(d, w, h, Math.max), pale = spread(d, w, h, Math.min), left = new Uint8Array(n); // left：图案里还没归到哪一块的
    for (let i = 0; i < n; i++) left[i] = deep[i] > apart && (pale[i] > apart || d[i] > deep[i] / 2) ? 1 : 0;
    const label = new Int32Array(n), wall = new Uint8Array(n);
    let thin = 0, solid = 0;
    const drawn = left.slice();
    has.forEach((yes, k) => { // 细线条：从这条边到对面那条边。正中是底色的，是两块之间的细缝，不算线条
      if (!yes || !drawn[Math.round(mid[4 * k + 1]) * w + Math.round(mid[4 * k])]) return;
      const dx = 2 * (mid[4 * k] - spot[4 * k]), dy = 2 * (mid[4 * k + 1] - spot[4 * k + 1]), steps = Math.max(1, Math.ceil(2 * Math.hypot(dx, dy)));
      for (let s = 0; s <= steps; s++) {
        const j = Math.round(spot[4 * k + 1] + (dy * s) / steps) * w + Math.round(spot[4 * k] + (dx * s) / steps);
        for (const e of [j, j - 1, j + 1, j - w, j + w]) if (left[e]) { left[e] = 0; label[e] = -1; thin++; }
      }
    });
    for (const i of at) for (const e of [0, 1, -1, w, -w, w + 1, w - 1, 1 - w, -1 - w]) wall[i + e] = 1; // 墙加厚一圈，边缘断了一两个像素也漏不过去
    let last = 0;
    const small = (0.012 * Math.max(w, h)) ** 2, ring = [];
    const flood = (from, ok) => { const list = [from]; label[from] = ++last; for (let q = 0; q < list.length; q++) { const i = list[q], x = i % w; for (const j of [x && i - 1, x < w - 1 && i + 1, i - w, i + w]) if (j > 0 && j < n && !label[j] && ok(j)) { label[j] = last; list.push(j); } } return list; };
    for (let i = 0; i < n; i++) if (left[i] && !wall[i] && !label[i]) { const list = flood(i, (j) => left[j] && !wall[j]); if (list.length < small) { for (const j of list) label[j] = 0; last--; for (const j of list) wall[j] = 1; } else for (const j of list) ring.push(j); }
    for (let q = 0; q < ring.length; q++) { const i = ring[q], x = i % w; for (const j of [x && i - 1, x < w - 1 && i + 1, i - w, i + w]) if (j > 0 && j < n && left[j] && !label[j]) { label[j] = label[i]; ring.push(j); } } // 墙和零碎并进旁边的块
    for (let i = 0; i < n; i++) if (left[i] && !label[i]) flood(i, (j) => left[j]);
    for (let i = 0; i < n; i++) if (label[i] > 0) solid++;
    return solid > 2 * thin ? { at: label } : { why: solid + thin ? '原图是细线稿' : '原图上没有色块' };
  }
  function spread(d, w, h, pick) { // 每个像素周围 5 × 5 里最大或最小的
    const row = new Float32Array(d.length), out = new Float32Array(d.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = d[y * w + x]; for (let e = Math.max(0, x - 2); e <= Math.min(w - 1, x + 2); e++) v = pick(v, d[y * w + e]); row[y * w + x] = v; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = row[y * w + x]; for (let e = Math.max(0, y - 2); e <= Math.min(h - 1, y + 2); e++) v = pick(v, row[e * w + x]); out[y * w + x] = v; }
    return out;
  }

  /* 重合多少。描边隔出来的每一块，算作参考图上占它最多的那一块（或者底色），再数有多少像素对得上。
   * open：描边有悬空的头，轮廓可能没闭合。返回 { area, open }，算不了是 { area: null, why } */
  function overlap(ref, pts, open) {
    const { w, h, blocks: { at, why } } = ref, n = w * h, wall = new Int32Array(n).fill(-1), mine = new Int32Array(n).fill(-1);
    if (!at) return { area: null, why };
    for (let i = 0; i < pts.length; i += 2) { const X = Math.round(pts[i]), Y = Math.round(pts[i + 1]); if (X >= 0 && Y >= 0 && X < w && Y < h) wall[Y * w + X] = i; }
    let parts = 0;
    for (let from = 0; from < n; from++) if (wall[from] < 0 && mine[from] < 0) {
      const list = [from]; mine[from] = parts;
      while (list.length) { const i = list.pop(), x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && wall[j] < 0 && mine[j] < 0) { mine[j] = parts; list.push(j); } }
      parts++;
    }
    for (let j = 0; j < n; j++) if (wall[j] >= 0) mine[j] = side(j); // 描边经过的像素：看它的中心在线的哪一边
    function side(j) {
      const i = wall[j], x = j % w, y = (j - x) / w, a = i >= 2 && Math.hypot(pts[i - 2] - pts[i], pts[i - 1] - pts[i + 1]) < 2 ? i - 2 : i, b = i + 3 < pts.length && Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]) < 2 ? i + 2 : i;
      const tx = pts[b] - pts[a], ty = pts[b + 1] - pts[a + 1], l = Math.hypot(tx, ty) || 1, s = (x - pts[i]) * -ty + (y - pts[i + 1]) * tx < 0 ? -1 : 1;
      for (const far of [1, 1.5, 2, 2.6]) { const X = Math.round(x - (s * far * ty) / l), Y = Math.round(y + (s * far * tx) / l); if (X >= 0 && Y >= 0 && X < w && Y < h && wall[Y * w + X] < 0) return mine[Y * w + X]; }
      return -1;
    }
    const tally = Array.from({ length: parts }, () => new Map());
    for (let j = 0; j < n; j++) if (mine[j] >= 0 && at[j] >= 0) { const t = tally[mine[j]]; t.set(at[j], (t.get(at[j]) || 0) + 1); }
    let both = 0, any = 0;
    for (const t of tally) {
      let kind = 0, most = 0;
      for (const [k, v] of t) if (v > most) { most = v; kind = k; }
      for (const [k, v] of t) if (k || kind) { any += v; if (k === kind) both += v; }
    }
    const area = any ? both / any : 0;
    return open && area < 0.8 ? { area: null, why: '轮廓还没闭合', open } : { area, open };
  }

  /* 离通过还差什么，空的就是通过：missed 有漏画，extra 有多画，off 两样都有，多半是画了但位置不对，
   * open 轮廓没闭合，area 叠起来还不到一半。
   * 漏画、多画各自加起来不能超过 5%；连着的一段也不能长过对角线的 3%，不然复杂的图案整条少一根也算不出来。 */
  function lack(r) {
    const missed = !r.hit || r.missed > 0.05 || r.gap > 0.03, extra = r.extra > 0.05 || r.spill > 0.03;
    if (missed || extra) return missed && extra ? 'off' : missed ? 'missed' : 'extra';
    if (r.open) return 'open';
    return r.area !== null && r.area < 0.5 ? 'area' : '';
  }
  const good = (r) => (r.area === null ? !r.open : r.area >= 0.95) && r.mean <= 0.005 && r.extra <= 0.05 && r.missed <= 0.05 && r.hit > 0;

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
   * 这样找到的位置，贴得准的线最多，剩下的可能差得超过 2%。比例差一点的图形，换个位置每条线也许就都在 2% 以内了，找得到就换过去（level）。
   * 画了但位置不对，多画、漏画会一起出现，也差不多多。只有一样的，是真的少了一笔或者多了一笔，不挪：挪开了，旁边的线会来顶替。
   * 返回 { x, y, turn, zoom, cx, cy } 和贴合后的得分：绕 (cx, cy) 转、缩放，再移动 (x, y)。 */
  function fit(ref, pts, lean = 0, keep = false) {
    const at = ({ x, y, turn, zoom, cx, cy }) => { const f = { x, y, turn, zoom, cx, cy }; return { ...f, ...rate(ref, move(f, pts)) }; };
    const a = at(seek(ref, pts, lean, keep));
    if (!lack(a) || 4 * Math.min(a.extra, a.missed) < Math.max(a.extra, a.missed) || a.missed > 0.5) return a; // 还有一大半没画的，挪到哪里都不会通过
    const b = at(level(ref, pts, a));
    return lack(b) ? a : b;
  }
  /* 从 f 出发，挪一点、转一点、放大缩小一点，让差得超过 2% 的线越少越好。远近量得和打分一样准，只是隔几个点取一个。
   * 先按缓坡走：快到 2% 的就开始算，知道往哪边挪；再按超没超过细调。只走后一步容易卡在半路 */
  function level(ref, pts, f) {
    const { spot, mid, has, near, nearMid } = ref, box = size(pts), q = 700 / box.d, W = 704, unit = box.d / 2, full = (FULL * size(move(f, pts)).d) / f.zoom;
    const own = Float64Array.from(pts, (v, i) => (v - (i % 2 ? box.y : box.x)) * q + W / 2), back = along(own, W, W); // 固定在图形自己身上，只用做一次
    const some = (n) => { const each = Math.max(1, Math.floor(n / 450)); return Array.from({ length: Math.ceil(n / each) }, (_, i) => i * each); }, mine = some(pts.length / 2), theirs = some(has.length);
    const cost = (bad) => ([x, y, a, s]) => { // bad：差了 2% 的几倍，算多坏
      const k = Math.exp(s / unit), cos = Math.cos(a / unit), sin = Math.sin(a / unit);
      let one = 0, two = 0;
      for (const i of mine) { const u = (pts[2 * i] - f.cx) * k, v = (pts[2 * i + 1] - f.cy) * k, X = f.cx + x + u * cos - v * sin, Y = f.cy + y + u * sin + v * cos; one += bad(Math.min(near(X, Y), nearMid ? nearMid(X, Y) : Infinity) / k / full); }
      const off = (X, Y) => { const u = (X - f.cx - x) / k, v = (Y - f.cy - y) / k; return back((u * cos + v * sin + f.cx - box.x) * q + W / 2, (v * cos - u * sin + f.cy - box.y) * q + W / 2) / q; };
      for (const i of theirs) two += bad(Math.min(off(spot[4 * i], spot[4 * i + 1]), has[i] ? off(mid[4 * i], mid[4 * i + 1]) : Infinity) / full);
      return one / mine.length + two / theirs.length;
    };
    let at = [f.x, f.y, f.turn * unit, Math.log(f.zoom) * unit];
    for (const bad of [(d) => Math.max(0, Math.min(1, 2 * d - 1.6)) + 0.05 * Math.min(4, d * d), (d) => (d < 1 ? 0 : 1) + 0.1 * Math.min(4, d * d)]) at = walk(at, cost(bad), full, 0.03);
    return { x: at[0], y: at[1], turn: at[2] / unit, zoom: Math.exp(at[3] / unit), cx: f.cx, cy: f.cy };
  }
  // 四个量（左右、上下、转、缩放）轮着加一步、减一步，变好就走过去，都不更好就把步子减半。flat：不转
  function walk(best, cost, from, end, flat) {
    let low = cost(best);
    for (let step = from; step > end; step /= 2) for (let again = true, t = 0; again && t < 40; t++) {
      again = false;
      for (let i = 0; i < 4; i++) if (i !== 2 || !flat) for (const s of [step, -step]) {
        const next = best.slice(); next[i] += s;
        const v = cost(next);
        if (v < low) { low = v; best = next; again = true; break; }
      }
    }
    return best;
  }
  function seek(ref, pts, lean, keep) {
    const { w, h, aim: at, far } = ref, n = pts.length / 2, box = size(pts), D = box.d, m = middle(n, (i) => [pts[2 * i], pts[2 * i + 1]]);
    if (!n || !at.length || !m.r) return { x: 0, y: 0, turn: 0, zoom: 1, cx: m.x, cy: m.y };
    // 描边也做一张“离最近的描边有多远”的图，固定在图形自己身上，这样参考图的边缘反过来量也只要查表
    const q = 700 / D, W = Math.ceil(1.4 * D * q) + 2, half = W / 2, own = new Uint8Array(W * W);
    for (let i = 0; i < pts.length; i += 2) own[Math.round((pts[i + 1] - box.y) * q + half) * W + Math.round((pts[i] - box.x) * q + half)] = 1;
    const back = distance(own, W, W), mine = [], every = Math.max(1, Math.floor(n / 900)), whole = ref.parts[0]?.some || [], tol = D * ROUGH;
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
    const settle = (best, theirs, reaches, end, skip, flat) => { // 先放眼远处找大致位置，再只看近处细调，免得被图案以外的边缘带偏
      for (const reach of reaches) best = walk(best, (at) => cost(at, theirs, D * reach, skip), (D * reach) / 2, end, flat);
      return best;
    };
    const done = (b) => {
      const out = { x: b[0], y: b[1], turn: b[2] / unit, zoom: Math.exp(b[3] / unit), cx: m.x, cy: m.y };
      return { ...out, ...rough(ref, move(out, pts)) };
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

  return { reference, rate, overlap, lack, good, fit, move, distance, FULL };
});
