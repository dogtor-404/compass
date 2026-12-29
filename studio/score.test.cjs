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
const pct = (r) => `总 ${(r.score * 100).toFixed(1)}，描边对上 ${(r.hit * 100).toFixed(1)}，原图画到 ${(r.cover * 100).toFixed(1)}`;
const disk = (cx, cy, r) => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 < r * r;
const two = (x, y) => disk(180, 200, 90)(x, y) || disk(420, 200, 90)(x, y);
const near = (v, want, by) => assert(Math.abs(v - want) <= by, `应该约为 ${want}，实际 ${v}`);

const one = paint(600, 400, disk(300, 200, 150)), pair = paint(600, 400, two);
test('一模一样，满分', () => { const r = Score.rate(one, arc(300, 200, 150)); assert(r.score > 0.999); return pct(r); });
test('只画了一半：画的都对，原图只画到一半', () => { const r = Score.rate(pair, arc(180, 200, 90)); near(r.hit, 1, 0.001); near(r.cover, 0.5, 0.01); near(r.score, 2 / 3, 0.01); return pct(r); });
test('多画了一倍：原图都画到，描边只对一半', () => { const r = Score.rate(paint(600, 400, disk(180, 200, 90)), [...arc(180, 200, 90), ...arc(420, 200, 90)]); near(r.hit, 0.5, 0.01); near(r.cover, 1, 0.001); return pct(r); });
test('容差边上：半径差 0.75 倍容差算对，差 1.3 倍就不算', () => {
  const tol = 300 * Math.SQRT2 * 0.0075, a = Score.rate(one, arc(300, 200, 150 + 0.75 * tol)), b = Score.rate(one, arc(300, 200, 150 + 1.3 * tol));
  assert(a.score > 0.97, pct(a)); assert(b.score < 0.05, pct(b)); return `容差 ${tol.toFixed(1)} 像素`;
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
test('自动贴合不会把不对的图形说成对的', () => { const p = arc(300, 200, 150, 0, TAU, 0.8), r = Score.rate(one, Score.move(Score.fit(one, p), p)); assert(r.score < 0.6, pct(r)); return pct(r); });
console.log(bad ? `\n${bad} 项没通过` : '\n全部通过');
process.exitCode = bad ? 1 : 0;
