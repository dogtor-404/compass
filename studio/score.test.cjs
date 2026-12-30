/* 边缘相似度的测试：node studio/score.test.cjs
 * 用算出来的图，所以该得几分是事先知道的。 */
'use strict';
const assert = require('assert'), Score = require('./score.js');
const TAU = 2 * Math.PI;
let bad = 0;
const test = (name, fn) => { try { const s = fn(); console.log(`通过  ${name}${s ? `　${s}` : ''}`); } catch (e) { bad++; console.log(`没通过  ${name}\n      ${e.message}`); } };

// 画一张图：inside(x, y) 说哪里有颜色，每个像素取 4×4 个点抗锯齿
function paint(w, h, inside, ink = [24, 61, 54], paper = [255, 255, 255], noise = 0) {
  const out = new Uint8ClampedArray(w * h * 4);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let n = 0;
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if (inside(x - 0.375 + a / 4, y - 0.375 + b / 4)) n++;
    for (let c = 0; c < 3; c++) out[(y * w + x) * 4 + c] = paper[c] + ((ink[c] - paper[c]) * n) / 16 + noise * rnd();
    out[(y * w + x) * 4 + 3] = 255;
  }
  return Score.reference(out, w, h);
}
const arc = (x, y, r, a = 0, b = TAU, squash = 1) => { const out = [], n = Math.ceil((b - a) * r * 1.2); for (let i = 0; i < n; i++) out.push(x + r * Math.cos(a + ((b - a) * i) / n), y + squash * r * Math.sin(a + ((b - a) * i) / n)); return out; };
const pct = (r) => `总 ${(r.score * 100).toFixed(1)}，描边 ${(r.hit * 100).toFixed(1)}，原图 ${(r.cover * 100).toFixed(1)}，平均差 ${(r.mean * 100).toFixed(3)}%，最多 ${(r.most * 100).toFixed(2)}%`;
const disk = (cx, cy, r) => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 < r * r;
const two = (x, y) => disk(180, 200, 90)(x, y) || disk(420, 200, 90)(x, y);
const near = (v, want, by) => assert(Math.abs(v - want) <= by, `应该约为 ${want}，实际 ${v}`);

const one = paint(600, 400, disk(300, 200, 150)), pair = paint(600, 400, two);
test('一模一样，99% 以上，差的是量的误差', () => { const r = Score.rate(one, arc(300, 200, 150)); assert(r.score > 0.99 && r.extra === 0 && r.missed === 0, pct(r)); return pct(r); });
test('只画了一半：画的都对，原图只画到一半', () => { const r = Score.rate(pair, arc(180, 200, 90)); near(r.hit, 1, 0.01); near(r.cover, 0.5, 0.01); near(r.score, 2 / 3, 0.01); near(r.extra, 0, 0.001); near(r.missed, 0.5, 0.01); return pct(r); });
test('多画了一倍：原图都画到，描边只对一半', () => { const r = Score.rate(paint(600, 400, disk(180, 200, 90)), [...arc(180, 200, 90), ...arc(420, 200, 90)]); near(r.hit, 0.5, 0.01); near(r.cover, 1, 0.01); near(r.extra, 0.5, 0.01); near(r.missed, 0, 0.001); return pct(r); });
test('差多少就报多少、扣多少：半径画大 1、2、4、6 像素，再大到 12 像素就是零分', () => {
  const out = [];
  for (const by of [1, 2, 4, 6]) {
    const D = 2 * (150 + by) * Math.SQRT2, r = Score.rate(one, arc(300, 200, 150 + by));
    near(r.mean * D, by, 0.1); near(r.most * D, by, 0.35); near(r.score, 1 - by / (Score.FULL * D), 0.012); out.push((r.score * 100).toFixed(1));
  }
  const far = Score.rate(one, arc(300, 200, 162)); assert(far.score === 0 && far.extra === 1 && far.missed === 1, pct(far));
  return out.join('、');
});
test('往一边挪了 3 像素也看得出来', () => { const r = Score.rate(one, arc(303, 200, 150)), D = 300 * Math.SQRT2; near(r.most * D, 3, 0.35); near(r.mean * D, 3 * 2 / Math.PI, 0.1); return pct(r); });
test('参考图是细线条：描在正中、两边都描，都算重合；描偏了照样扣', () => {
  const ref = paint(600, 400, (x, y) => Math.abs(Math.hypot(x - 300, y - 200) - 150) < 2), mid = Score.rate(ref, arc(300, 200, 150)), both = Score.rate(ref, [...arc(300, 200, 148), ...arc(300, 200, 152)]), off = Score.rate(ref, arc(300, 200, 156));
  assert(mid.score > 0.99, pct(mid)); assert(both.score > 0.99, pct(both)); assert(off.score < 0.6, pct(off)); return `${pct(mid)}；描偏 6 像素 ${pct(off)}`;
});
test('偏胖一点点的椭圆骗不过去', () => { const r = Score.rate(one, arc(300, 200, 150, 0, TAU, 0.95)); assert(r.score < 0.75, pct(r)); return pct(r); });
test('四周留白多少不影响分数', () => { const r = Score.rate(paint(1000, 900, disk(600, 500, 150)), arc(600, 500, 154)), s = Score.rate(one, arc(300, 200, 154)); near(r.score, s.score, 0.02); return `${pct(r)}；${pct(s)}`; });
test('图大图小分数差不多', () => { const r = Score.rate(paint(240, 160, disk(120, 80, 60)), arc(120, 80, 60 * 0.99)), s = Score.rate(paint(960, 640, disk(480, 320, 240)), arc(480, 320, 240 * 0.99)); near(r.score, s.score, 0.06); return `${pct(r)}；${pct(s)}`; });
test('颜色很浅、亮度相近、有噪点，也找得到边', () => {
  for (const [ink, paper, noise] of [[[225, 232, 225], [255, 255, 255], 0], [[200, 60, 60], [60, 128, 60], 0], [[24, 61, 54], [250, 245, 230], 24]]) { const r = Score.rate(paint(600, 400, disk(300, 200, 150), ink, paper, noise), arc(300, 200, 150)); assert(r.score > 0.97, `${ink} / ${paper}：${pct(r)}`); }
});
test('空图、没有描边、整个画在图外，都是零分，不出错', () => {
  assert.strictEqual(Score.rate(paint(200, 100, () => false), arc(100, 50, 30)).score, 0);
  assert.strictEqual(Score.rate(one, []).score, 0); assert.strictEqual(Score.rate(one, arc(2000, 200, 100)).score, 0);
});
test('距离和逐个量的一样', () => {
  const w = 37, h = 23, m = new Uint8Array(w * h); for (const i of [5, 90, 411, 700]) m[i] = 1;
  const d = Score.distance(m, w, h);
  for (let i = 0; i < w * h; i++) near(d[i], Math.min(...[5, 90, 411, 700].map((j) => Math.hypot((i % w) - (j % w), Math.floor(i / w) - Math.floor(j / w)))), 1e-4);
});
test('自动贴合：手拖歪了能找回来', () => {
  const bean = (x, y) => disk(300, 200, 120)(x, y) || disk(400, 160, 60)(x, y), ref = paint(600, 400, bean), shape = [];
  for (const [x, y, r, X, Y, R] of [[300, 200, 120, 400, 160, 60], [400, 160, 60, 300, 200, 120]]) { const p = arc(x, y, r); for (let i = 0; i < p.length; i += 2) if (!disk(X, Y, R)(p[i], p[i + 1])) shape.push(p[i], p[i + 1]); }
  const out = [];
  for (const [dx, dy, turn, zoom] of [[9, -7, 0.07, 1.04], [-10, 6, -0.08, 0.95], [4, 12, 0.05, 0.97], [60, -70, 2.6, 0.6], [-90, 40, -1.4, 1.5]]) {
    const off = [];
    for (let i = 0; i < shape.length; i += 2) { const x = (shape[i] - 320) * zoom, y = (shape[i + 1] - 200) * zoom; off.push(320 + dx + x * Math.cos(turn) - y * Math.sin(turn), 200 + dy + x * Math.sin(turn) + y * Math.cos(turn)); }
    const before = Score.rate(ref, off), after = Score.rate(ref, Score.move(Score.fit(ref, off), off));
    assert(before.score < 0.6 && after.score > 0.99, `${pct(before)} → ${pct(after)}`);
    out.push(`${(before.score * 100).toFixed(0)} → ${(after.score * 100).toFixed(1)}`);
  }
  return out.join('，');
});
test('自动贴合：参考图是粗线条，描边贴在线条正中', () => {
  const ring = (x, y) => Math.abs(Math.hypot(x - 300, y - 200) - 150) < 2 || (Math.abs(x - 300) < 60 && Math.abs(y - 260) < 40), ref = paint(600, 400, ring), p = arc(312, 190, 158);
  for (let i = 0; i <= 126; i++) p.push(312 + 126.4 * (i / 126 - 0.5), 190 + 21.1); for (let i = 0; i <= 126; i++) p.push(312 + 126.4 * (i / 126 - 0.5), 190 + 105.3); for (let i = 0; i <= 84; i++) p.push(312 - 63.2, 211.1 + i, 312 + 63.2, 211.1 + i);
  const r = Score.rate(ref, Score.move(Score.fit(ref, p), p)); assert(r.score > 0.98, pct(r)); return pct(r);
});
test('自动贴合：旁边有一块别的东西也不受影响', () => {
  const bean = (x, y) => disk(300, 200, 120)(x, y) || disk(400, 160, 60)(x, y), ref = paint(900, 400, (x, y) => bean(x, y) || (Math.abs(x - 780) < 60 && Math.abs(y - 330) < 12)), p = [];
  for (const [x, y, r, X, Y, R] of [[300, 200, 120, 400, 160, 60], [400, 160, 60, 300, 200, 120]]) { const c = arc(x, y, r); for (let i = 0; i < c.length; i += 2) if (!disk(X, Y, R)(c[i], c[i + 1])) p.push(c[i] + 25, c[i + 1] - 18); }
  const r = Score.rate(ref, Score.move(Score.fit(ref, p), p)); assert(r.hit > 0.98 && r.cover < 0.9, pct(r)); return pct(r);
});
test('自动贴合：图形不对称，歪成任何角度都找得到，一次不超过一秒', () => {
  const at = (x, y, r) => [x, y, r], parts = [at(300, 200, 110), at(400, 150, 60), at(230, 290, 50)], ref = paint(700, 500, (x, y) => parts.some(([a, b, r]) => disk(a, b, r)(x, y))), p = [];
  for (const me of parts) { const c = arc(...me); for (let i = 0; i < c.length; i += 2) if (!parts.some((o) => o !== me && disk(...o)(c[i], c[i + 1]))) p.push(c[i], c[i + 1]); }
  let low = 1, slow = 0;
  for (let k = 0; k < 12; k++) { const off = Score.move({ x: 60 - 11 * k, y: 9 * k - 40, turn: 0.2 + k * 0.52, zoom: 0.6 + k * 0.09, cx: 310, cy: 210 }, p), t = Date.now(), f = Score.fit(ref, off); slow = Math.max(slow, Date.now() - t); low = Math.min(low, Score.rate(ref, Score.move(f, off)).score); }
  assert(low > 0.98 && slow < 1000, `最低 ${low}，最慢 ${slow} 毫秒`); return `12 个角度最低 ${(low * 100).toFixed(1)}，最慢 ${slow} 毫秒`;
});
test('自动贴合：转几个角度都对得上的，选离正放最近的', () => {
  const petals = Array.from({ length: 6 }, (_, i) => [350 + 130 * Math.cos(i * TAU / 6), 250 + 130 * Math.sin(i * TAU / 6), 50]), ref = paint(700, 500, (x, y) => petals.some(([a, b, r]) => disk(a, b, r)(x, y))), p = petals.flatMap((c) => arc(...c)), out = [];
  for (const start of [0.45, 1.6, 3, -2]) { const off = Score.move({ x: 20, y: 10, turn: start, zoom: 0.8, cx: 350, cy: 250 }, p), f = Score.fit(ref, off, start), left = Math.abs(Math.asin(Math.sin((start + f.turn) / 2))) * 720 / TAU; assert(f.score > 0.99 && (left < 1), `贴合后还歪 ${left.toFixed(1)} 度，${f.score}`); out.push(left.toFixed(1)); }
  return `还歪 ${out.join('、')} 度`;
});
test('自动贴合：图上有边框、标题，也找得到图案', () => {
  const bean = (x, y) => disk(320, 260, 90)(x, y) || disk(400, 220, 45)(x, y), words = (x, y) => y > 40 && y < 70 && x > 60 && x < 420 && Math.floor(x / 9) % 2 === 0, frame = (x, y) => (x < 14 || x > 686 || y < 14 || y > 486) && x > 8 && x < 692 && y > 8 && y < 492, p = [], out = [];
  for (const [x, y, r, X, Y, R] of [[320, 260, 90, 400, 220, 45], [400, 220, 45, 320, 260, 90]]) { const c = arc(x, y, r); for (let i = 0; i < c.length; i += 2) if (!disk(X, Y, R)(c[i], c[i + 1])) p.push(c[i], c[i + 1]); }
  for (const extra of [words, frame, (x, y) => words(x, y) || frame(x, y)]) { const f = Score.fit(paint(700, 500, (x, y) => bean(x, y) || extra(x, y)), Score.move({ x: 70, y: 50, turn: 0, zoom: 1.7, cx: 300, cy: 200 }, p)); assert(f.hit > 0.98, pct(f)); out.push(`${(f.hit * 100).toFixed(0)}`); }
  return `描边对上 ${out.join('、')}`;
});
test('自动贴合：比例差一点，只要有个位置每条线都差不到 2%，从哪里开始都找得到；没有的就是没有', () => {
  const out = [], ref = paint(600, 400, (x, y) => (disk(240, 200, 122)(x, y) && !disk(240, 200, 83)(x, y)) || (disk(360, 200, 122)(x, y) && !disk(360, 200, 83)(x, y))); // 两个套在一起的圆环
  for (const [r, want] of [[83, true], [90, true], [92, true], [99, false]]) { // 内圈画大了几个像素
    const p = [240, 360].flatMap((x) => [120, r].flatMap((q) => { const c = arc(x, 200, q), o = []; for (let i = 0; i < c.length; i += 2) { const other = Math.hypot(c[i] - (600 - x), c[i + 1] - 200); if (other < r || other > 120 || Math.abs(other - q) < 1e-6) o.push(c[i], c[i + 1]); } return o; }));
    let ok = 0, all = 0;
    for (const zoom of [0.7, 0.96, 1, 1.03, 1.4]) for (const [x, y] of [[0, 0], [5, 3], [-6, 4]]) for (const keep of [false, true]) { const off = Score.move({ x, y, turn: 0, zoom, cx: 300, cy: 200 }, p); all++; if (!Score.lack(Score.fit(ref, off, 0, keep))) ok++; }
    out.push(`${r}：${ok}/${all}`); assert.strictEqual(ok, want ? all : 0, out.join('　'));
  }
  return out.join('　');
});
test('自动贴合：真少了一笔的，不靠把别的线挪过去顶替', () => {
  const slit = (x, y) => Math.abs(Math.hypot(x - 300, y - 200) - 177) < 1.5 && Math.abs(Math.atan2(y - 200, x - 300)) < 0.26, ref = paint(600, 400, (x, y) => disk(300, 200, 190)(x, y) && !slit(x, y)); // 细缝离外圈 2.4%，外圈往左挪几个像素就够得着
  for (const [x, y, zoom] of [[0, 0, 1], [4, 3, 0.97], [-5, 2, 1.03]]) { const p = Score.move({ x, y, turn: 0, zoom, cx: 300, cy: 200 }, arc(300, 200, 190)); assert.strictEqual(Score.lack(Score.fit(ref, p, 0, true)), 'missed'); }
  assert.strictEqual(Score.lack(Score.rate(ref, arc(296, 200, 190))), '');
});
test('自动贴合不会把不对的图形说成对的', () => { const p = arc(300, 200, 150, 0, TAU, 0.8), r = Score.rate(one, Score.move(Score.fit(one, p), p)); assert(r.score < 0.6, pct(r)); return pct(r); });

/* 重合多少：都用能算出准数的图形 */
const line = (...p) => { const out = []; for (let k = 0; k + 3 < p.length; k += 2) { const n = Math.ceil(Math.hypot(p[k + 2] - p[k], p[k + 3] - p[k + 1]) * 1.25); for (let i = 0; i <= n; i++) out.push(p[k] + ((p[k + 2] - p[k]) * i) / n, p[k + 1] + ((p[k + 3] - p[k + 1]) * i) / n); } return out; };
const box = (x0, y0, x1, y1) => line(x0, y0, x1, y0, x1, y1, x0, y1, x0, y0);
const mixed = (w, h, color) => { // color(x, y) 给出颜色，不给就是白底
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = [0, 0, 0]; for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) (color(x - 0.375 + a / 4, y - 0.375 + b / 4) || [255, 255, 255]).forEach((v, c) => { s[c] += v / 16; }); out.set([...s, 255], (y * w + x) * 4); }
  return Score.reference(out, w, h);
};
const share = (r) => (r.area === null ? r.why : (r.area * 100).toFixed(2));
test('重合：一模一样是 100%，画大画小、挪开都和算出来的一样', () => {
  const out = [], R = 150;
  for (const [by, move] of [[0, 0], [3, 0], [-3, 0], [12, 0], [0, 3], [0, 20]]) {
    const r = R + by, lens = 2 * R * R * Math.acos(move / 2 / R) - (move / 2) * Math.sqrt(4 * R * R - move * move), want = move ? lens / (TAU * R * R - lens) : (Math.min(r, R) / Math.max(r, R)) ** 2;
    const got = Score.overlap(one, arc(300 + move, 200, r)); near(got.area, want, 0.003); out.push(share(got));
  }
  return out.join('、');
});
test('重合：圆画成方块', () => { const r = Score.overlap(one, box(160, 60, 440, 340)); let a = 0, b = 0; for (let y = 0.5; y < 400; y++) for (let x = 0.5; x < 600; x++) { const p = disk(300, 200, 150)(x, y), q = Math.abs(x - 300) < 140 && Math.abs(y - 200) < 140; if (p && q) a++; if (p || q) b++; } near(r.area, a / b, 0.005); return share(r); });
test('重合：漏了一块、中间的洞没画，都少算', () => {
  const half = Score.overlap(pair, arc(180, 200, 90)), ring = paint(600, 400, (x, y) => disk(300, 200, 150)(x, y) && !disk(300, 200, 60)(x, y)), hole = Score.overlap(ring, arc(300, 200, 150)), full = Score.overlap(ring, [...arc(300, 200, 150), ...arc(300, 200, 60)]);
  near(half.area, 0.5, 0.005); near(hole.area, 1 - 0.16, 0.005); assert(full.area > 0.997); return `${share(half)}、${share(hole)}、画全了 ${share(full)}`;
});
test('重合：图案里不同颜色的几块要各自对上，颜色渐变的算一块', () => {
  const red = [220, 60, 50], blue = [60, 120, 240], flag = mixed(600, 400, (x, y) => (Math.abs(x - 300.3) < 200 && Math.abs(y - 200.3) < 100 ? (x < 300.3 ? red : blue) : null)), fade = mixed(600, 400, (x, y) => (Math.abs(x - 300.3) < 200 && Math.abs(y - 200.3) < 100 ? red.map((v, c) => v + ((blue[c] - v) * (x - 100)) / 400) : null)), rim = box(100.3, 100.3, 500.3, 300.3);
  const [right, off, none, plain] = [Score.overlap(flag, [...rim, ...line(300.3, 100.3, 300.3, 300.3)]), Score.overlap(flag, [...rim, ...line(320.3, 100.3, 320.3, 300.3)]), Score.overlap(flag, rim), Score.overlap(fade, rim)];
  assert(right.area > 0.993, share(right)); near(off.area, 0.95, 0.006); near(none.area, 0.5, 0.01); assert(plain.area > 0.995, share(plain)); return `对 ${share(right)}，分界偏 20 像素 ${share(off)}，没画分界 ${share(none)}，渐变 ${share(plain)}`;
});
test('重合：底色有颜色、有噪点、颜色很浅，也认得出来', () => {
  for (const [ink, paper, noise] of [[[225, 232, 225], [255, 255, 255], 0], [[200, 60, 60], [60, 128, 60], 0], [[24, 61, 54], [250, 245, 230], 24]]) { const r = Score.overlap(paint(600, 400, disk(300, 200, 150), ink, paper, noise), arc(300, 200, 150)); assert(r.area > 0.99, `${ink} / ${paper}：${share(r)}`); }
});
test('重合：算不了的说清楚为什么', () => {
  const thin = paint(600, 400, (x, y) => Math.abs(Math.hypot(x - 300, y - 200) - 150) < 2), photo = mixed(600, 400, (x, y) => [x / 3, y / 2, (x + y) / 5]), whys = [Score.overlap(one, arc(300, 200, 150, 0, TAU * 0.9), true), Score.overlap(thin, arc(300, 200, 150)), Score.overlap(photo, arc(300, 200, 150))];
  assert(whys.every((r) => r.area === null && r.why), JSON.stringify(whys)); return whys.map(share).join('；');
});
test('重合：图案旁边有细线条，不影响色块', () => {
  const ref = paint(600, 400, (x, y) => disk(300, 200, 80)(x, y) || Math.abs(Math.hypot(x - 300, y - 200) - 150) < 2), r = Score.overlap(ref, [...arc(300, 200, 80), ...arc(300, 200, 150)]); assert(r.area > 0.995, share(r)); return share(r);
});
test('重合：两块之间的细缝不算线条，边上照样算', () => {
  const ref = paint(600, 400, (x, y) => Math.abs(y - 200.3) < 100 && Math.abs(x - 300.3) < 200 && Math.abs(x - 300.3) > 2), two = (by) => [...box(100.3, 100.3, 298.3 + by, 300.3), ...box(302.3 - by, 100.3, 500.3, 300.3)];
  const right = Score.overlap(ref, two(0)), over = Score.overlap(ref, two(1.4)); assert(right.area > 0.997, share(right)); near(over.area, 1 - (2 * 1.4 * 200) / 80000, 0.004); return `${share(right)}，各多画 1.4 像素 ${share(over)}`;
});
test('达标：重合、线条偏差、多画漏画都要够', () => {
  const judge = (ref, p) => Score.good({ ...Score.rate(ref, p), ...Score.overlap(ref, p) }), ring = mixed(600, 400, (x, y) => (disk(300, 200, 40)(x, y) ? [200, 40, 40] : disk(300, 200, 150)(x, y) ? [20, 20, 20] : null));
  assert(judge(one, arc(300, 200, 150)) && judge(one, arc(300, 200, 151.5))); // 差 1.5 像素，约 0.35%
  assert(!judge(one, arc(300, 200, 150, 0, TAU, 0.95)), '扁 5% 的椭圆'); assert(!judge(ring, arc(300, 200, 150)), '漏了中间'); assert(!judge(one, [...arc(300, 200, 150), ...arc(300, 200, 60)]), '多画一圈'); assert(!judge(one, arc(2000, 200, 100)), '画在图外');
  const gap = arc(300, 200, 150, 0, TAU * 0.98); assert(!Score.good({ ...Score.rate(one, gap), ...Score.overlap(one, gap, true) }), '没闭合');
});
test('最长的一段：漏画、多画各连着多长，占对角线多少', () => {
  const gap = Score.rate(one, arc(300, 200, 150, 0, TAU * 0.9)), D = 300 * Math.SQRT2, spill = Score.rate(one, [...arc(300, 200, 150), ...arc(300, 200, 20), ...line(300, 260, 330, 260)]), none = Score.rate(one, arc(300, 200, 150));
  near(gap.gap, (0.1 * TAU * 150 - 2 * Score.FULL * D) / D, 0.03); near(spill.spill, (TAU * 20) / D, 0.01); assert(!none.gap && !none.spill); return `漏 ${(gap.gap * 100).toFixed(1)}%，多 ${(spill.spill * 100).toFixed(1)}%`;
});
test('通过：比例差一点不要紧；少画、多画、没接上的都不算', () => {
  const judge = (ref, p, open) => { const r = { ...Score.rate(ref, p), ...Score.overlap(ref, p, open) }; return { ...r, lack: Score.lack(r), good: Score.good(r) }; }, is = (r, want, name) => assert.strictEqual(r.lack, want, `${name}：${pct(r)}，${share(r)}`);
  const ring = paint(600, 400, (x, y) => disk(300, 200, 150)(x, y) && !disk(300, 200, 104)(x, y)), out = arc(300, 200, 150), thin = judge(ring, [...out, ...arc(300, 200, 112)]); // 圈细了一截，重合只有八成多
  is(thin, '', '圈细一点'); assert(!thin.good, '圈细一点没有达标'); is(judge(ring, [...out, ...arc(300, 200, 122)]), 'off', '圈细太多'); is(judge(ring, out), 'missed', '少一圈'); is(judge(ring, [...out, ...arc(300, 200, 104), ...arc(300, 200, 60)]), 'extra', '多一圈');
  is(judge(ring, [...arc(300, 200, 150, 0, TAU * 0.97), ...arc(300, 200, 104)], true), 'open', '没接上'); is(judge(one, []), 'missed', '什么都没画'); is(judge(one, arc(2000, 200, 100)), 'off', '画在图外');
  const dots = [180, 240, 300, 360, 420].map((x) => disk(x, 200, 9)), seeds = paint(600, 400, (x, y) => disk(300, 200, 190)(x, y) && !dots.some((d) => d(x, y))), all = [180, 240, 300, 360, 420].map((x) => arc(x, 200, 9)); // 复杂的图案少一小块，加起来只占百分之几
  is(judge(seeds, [...arc(300, 200, 190), ...all.flat()]), '', '五个小圆都画了'); const less = judge(seeds, [...arc(300, 200, 190), ...all.slice(1).flat()]); assert(less.missed < 0.05); is(less, 'missed', '少一个小圆');
  const rim = paint(600, 400, (x, y) => disk(300, 200, 150)(x, y) && !disk(300, 200, 138)(x, y)); is(judge(rim, arc(300, 200, 144)), 'area', '一圈两条边只描了一条'); is(judge(rim, [...out, ...arc(300, 200, 141)]), '', '细圈再细一点');
  const thread = paint(600, 400, (x, y) => Math.abs(Math.hypot(x - 300, y - 200) - 150) < 2); is(judge(thread, arc(300, 200, 153)), '', '细线稿只看线条');
});
console.log(bad ? `\n${bad} 项没通过` : '\n全部通过');
process.exitCode = bad ? 1 : 0;
