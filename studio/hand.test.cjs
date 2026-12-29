/* 动手画的测试：node studio/hand.test.cjs
 * 照着用户点的次序走一遍：看每次问什么、点中什么，写进稿子，再交给检查器。不开网页，网页上的样子和手感另外验。 */
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), Kanon = require(path.join(root, 'kanon/checker.js'));
const LIB = JSON.parse(fs.readFileSync(path.join(root, 'kanon/lib/index.json'), 'utf8')).map((name) => ({ name, text: fs.readFileSync(path.join(root, 'kanon/lib', name), 'utf8') }));
const { aim, draft, trace, ACTS } = (() => {
  const entry = 'export * as aim from "./hand/aim.js"; export * as draft from "./hand/draft.js"; export * as trace from "./hand/trace.js"; export { ACTS } from "./hand/acts.js";';
  const code = require('esbuild').buildSync({ stdin: { contents: entry, resolveDir: path.join(__dirname, 'src') }, bundle: true, format: 'cjs', write: false }).outputFiles[0].text;
  const m = { exports: {} };
  new Function('module', 'exports', code)(m, m.exports);
  return m.exports;
})();
let bad = 0;
const test = (name, fn) => { try { const s = fn(); console.log(`通过  ${name}${s ? `　${s}` : ''}`); } catch (e) { bad++; console.log(`没通过  ${name}\n      ${e.stack.split('\n').slice(0, 5).join('\n      ')}`); } };
const example = (name) => fs.readFileSync(path.join(root, 'kanon/examples', `${name}.kn`), 'utf8');
const check = (text) => { const r = Kanon.check(text, LIB); r.lines = text.split('\n'); return r; };
const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;

/* 一张纸：do('circle', P, P, Q) 就是点“圆”，再依次点图上这几个位置（以 PQ 为 1）。
 * 数字和字是按下面的按钮；对称、旋转在位置后面跟着点掉的几处，最后总是按“对称过去”“转一圈”。和网页上问的、写的是同一套 */
function sheet(text = '// 给图形起个名字\n') {
  let r = check(text), s = aim.survey(r), width = [], last = null, taps = 0, tool = '';
  const units = () => (r.units ||= draft.read(text).filter(draft.isInk).map((u) => ({ ...u, marks: r.strokes.filter((k) => k.line >= u.from && k.line <= u.to).map((k) => aim.shapeOf(r, k)) })));
  const facts = (said = [], chosen = null) => ({ s, said, width, last, units: units(), chosen });
  const ask = (name, said = []) => ACTS[name].ask(facts(said));
  function find(q, [x, y], h) { // 图上这个位置点中的是什么
    const p = { x, y }, lines = s.curves.filter((c) => aim.on(p, c));
    if (q.tap === 'point') return aim.spotAt(s, p);
    if (q.tap === 'cross') return s.crosses.find((c) => aim.near(p, c));
    if (q.tap === 'line') return lines.find((c) => c.type === 'line');
    if (q.tap === 'unit') return h.units.find((u) => u.marks.some((m) => aim.near(aim.closest(m, p), p)));
    assert(lines.length === 1, `(${x}, ${y}) 在 ${lines.length} 条线上，说不清是哪一段`);
    return { c: lines[0], chosen: new Set([aim.pieceAt(aim.pieces(s, lines[0]), aim.along(lines[0], p))]) };
  }
  function write(name, said, chosen) {
    const t = draft.pen(text, r); ACTS[name].write(t, facts(said, chosen));
    const next = t.text(), after = check(next);
    assert.strictEqual(after.status, 'pass', `${name} 写出来没通过：${after.problems[0]?.message}\n${next}`);
    if (name === 'circle') width = said.slice(1);
    text = next; r = after; s = aim.survey(r); width = width.map((p) => aim.spotAt(s, p));
    const c = name === 'ink' && said[0].chosen && s.curves.find((o) => o.name === said[0].c.name);
    last = c?.type === 'circle' ? c : null;
  }
  const me = {
    get text() { return text; }, get r() { return r; }, get s() { return s; }, get taps() { return taps; }, ask, write, facts,
    why: (name) => ACTS[name].blocked?.(s) ?? '',
    do(name, ...answers) { // 返回为什么不行；画成了就是空的
      assert(!me.why(name), `${name} 还不能用：${me.why(name)}`);
      if (tool !== name) taps++;                   // 动作一直选着，接着画同一样不用再点
      tool = name;
      const said = [], chosen = () => new Set(ACTS[name].choose(facts(said)));
      let q = ask(name), move = null;
      for (const a of answers) {
        assert(q, `${name} 已经问完了，多答了 ${a}`); taps++;
        const it = Array.isArray(a) ? find(q, a, facts(said, move)) : (q.side?.label === a ? q.side : q.keys?.find((k) => k.label.startsWith(String(a))))?.it;
        assert(it !== undefined, `“${q.text}”答不了 ${a}`);
        const no = q.why?.(it);
        if (no) return no;
        if (q.go) { if (!move.delete(it)) move.add(it); continue; }
        said.push(...[it].flat()); q = ask(name, said);
        if (q?.go) { move = chosen(); assert(move.size, '没有替用户挑好'); }
      }
      if (q?.go) taps++; else { assert(!q, `还在问：${q?.text}`); const no = ACTS[name].refuse?.(facts(said)); if (no) return no; }
      write(name, said, move);
      return '';
    },
    ink(mark) { // 描出 mark 这个样子：它盖住的几段，挨个点一下
      const c = s.curves.find((o) => (mark.shape === 'segment' ? o.type === 'line' && aim.on(mark.a, o) && aim.on(mark.b, o) : o.type === 'circle' && near(o, mark) && Math.abs(o.r - mark.r) < 1e-6)), done = me.marks();
      const list = aim.pieces(s, c).map(aim.pieceMark).filter((m) => aim.drawn(m, [mark]) && !aim.drawn(m, done));
      assert(list.length, '这条线上没有要描的那一段');
      const [m] = list, t = m.shape === 'segment' ? { x: m.a.x * 0.43 + m.b.x * 0.57, y: m.a.y * 0.43 + m.b.y * 0.57 } : { x: m.x + m.r * Math.cos((m.from ?? 0) + (m.sweep ?? 6) * 0.43), y: m.y + m.r * Math.sin((m.from ?? 0) + (m.sweep ?? 6) * 0.43) };
      assert.strictEqual(me.do('ink', [t.x, t.y]), '');
      if (list.length === 1) return;
      if (mark.shape === 'circle') { me.do('ink', '整个圆'); return; }
      me.ink(mark);                                // 描上一段，线可能又多断开几处，重新看
    },
    marks: () => r.strokes.map((k) => aim.shapeOf(r, k)),
    at: (x, y) => s.points.find((p) => near(p, { x, y }))?.name, // 这个位置上的点叫什么
  };
  return me;
}
const P = [0, 0], Q = [1, 0], SAME = '和上次一样', S3 = Math.sqrt(3), H = S3 / 2, UP = [0.5, H], LOW = [0.5, -H];
const deg = (t, r = 1, o = [0, 0]) => [o[0] + r * Math.cos((t * Math.PI) / 180), o[1] + r * Math.sin((t * Math.PI) / 180)];
const arc = ([x, y], a, b, r = 1) => ({ shape: 'arc', x, y, r, from: (a * Math.PI) / 180, sweep: ((b - a) * Math.PI) / 180 });
const ring = ([x, y], r = 1) => ({ shape: 'circle', x, y, r }), seg = (a, b) => ({ shape: 'segment', a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] } });
const steps = (text) => text.split('\n').filter((l) => l && !l.startsWith('//')), strokes = (a) => a.text.split('\n').filter((l) => l.startsWith('stroke'));
const alike = (a, name) => { // 描出来的和示例是同一个样子
  const b = check(example(name)), mine = a.marks(), other = b.strokes.map((k) => aim.shapeOf(b, k));
  assert(mine.every((m) => aim.drawn(m, other)), '多描了'); assert(other.every((m) => aim.drawn(m, mine)), '少描了');
  return `点了 ${a.taps} 下，${steps(a.text).length} 行`;
};

test('交点的次序和检查器一样，相切只算一个', () => {
  let n = 0;
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : path.join(dir, e.name)));
  for (const file of walk(path.join(root, 'kanon/examples')).filter((f) => !/batman|nautilus/.test(f))) { // 这两份太大，别的够用了
    const text = fs.readFileSync(file, 'utf8'), r = check(text);
    for (const m of text.matchAll(/^\s*([\w, ]+?)\s*=\s*meet\((\w+), (\w+)\)/gm)) {
      const names = m[1].split(',').map((x) => x.trim()), [x, y] = [m[2], m[3]].map((q) => r.objects[r.names[q]]);
      if (!x || !y || names.some((q) => q !== '_' && !(q in r.names))) continue; // 函数里面的名字外面看不到
      const got = aim.meets(x, y);
      assert.strictEqual(got.length, names.length, `${path.basename(file)}：${m[0]}`);
      names.forEach((q, i) => { if (q !== '_') { n++; assert(near(r.objects[r.names[q]], got[i]), `${path.basename(file)}：${m[0]}`); } });
    }
  }
  return `核对了 ${n} 个`;
});
test('图上每个交叉的地方，点了写进稿子，检查器都认，也没取错', () => {
  let n = 0;
  for (const name of ['flower', 'trisect', 'bisector', 'gaigong/three-centre-arch', 'gaigong/gothic-window', 'logo/chrome', 'logo/benz']) {
    const text = example(name), r = check(text);
    for (const x of aim.survey(r).crosses) {
      const t = draft.pen(text, r), got = t.point(x), after = check(t.text());
      assert.strictEqual(after.status, 'pass', `${name}：${after.problems[0]?.message}`);
      assert(near(after.objects[after.names[got]], x), `${name} 取错了点`); n++;
    }
  }
  return `${n} 个`;
});
test('鱼膘形：交点不用先取，描边时自己写上', () => {
  const a = sheet(); a.do('circle', P, P, Q); a.do('circle', Q, SAME); a.ink(arc(P, -60, 60)); a.ink(arc(Q, 120, 240));
  assert.deepStrictEqual(steps(a.text), ['a = circle(P, Q)', 'b = circle(Q, P)', 'A, B = meet(a, b)', 'stroke arc(a, B, A)', 'stroke arc(b, A, B)']);
  return alike(a, 'vesica');
});
test('中垂线、三等分的作法，一步步都做得出来', () => {
  const a = sheet(); a.do('circle', P, P, Q); a.do('circle', Q, SAME); a.do('line', P, Q); a.do('line', UP, LOW); a.do('cross', [0.5, 0]);
  assert(a.at(0.5, 0)); const one = a.taps;
  a.do('circle', LOW, SAME); a.do('line', Q, LOW); a.do('line', P, LOW); a.do('line', UP, [0, -2 * H]); a.do('line', UP, [1, -2 * H]); a.do('cross', [1 / 3, 0]); a.do('cross', [2 / 3, 0]);
  assert(a.at(1 / 3, 0) && a.at(2 / 3, 0)); return `点了 ${one} 下和 ${a.taps} 下`;
});
test('六瓣花：交叉的地方直接当圆心', () => {
  const a = sheet(); a.do('circle', P, P, Q); a.do('circle', Q, SAME); for (const i of [1, 2, 3, 4, 5]) a.do('circle', deg(60 * i), SAME);
  a.ink(ring(P)); for (let i = 0; i < 6; i++) a.ink(arc(deg(60 * i), 60 * i + 120, 60 * i + 240));
  assert.strictEqual(a.r.stats.circles, 7); return alike(a, 'flower');
});
test('Chrome 标志：转三份只画一条分界线，中间的圆量出五分之二', () => {
  const a = sheet(); a.do('circle', P, P, Q); a.ink(ring(P)); a.do('line', P, Q); a.do('perp', [0.3, 0], P); a.do('circle', [0, 1], SAME); a.do('line', [-H, 0.5], [H, 0.5]);
  a.do('circle', P, P, [0, 0.5]); a.ink(ring(P, 0.5)); a.ink(seg([0, 0.5], [H, 0.5])); a.do('rotate', P, 3); a.do('divide', P, Q, 5); a.do('circle', P, P, [0.4, 0]); a.ink(ring(P, 0.4));
  assert.match(a.text, /rotate\(P, \w, \w\) \{\n {2}stroke segment/); return alike(a, 'logo/chrome'); // 同心的整圆转了还是老样子，不用搬
});
test('奔驰标志：只画六分之一，对称以后再转三份', () => {
  const a = sheet(), D = [0, 1 - S3], hub = (S3 - 1) / 4;
  a.do('circle', P, P, Q); a.do('line', P, Q); a.do('perp', [0.3, 0], P); a.do('divide', P, Q, 3); a.do('divide', P, [1 / 3, 0], 3);
  a.do('circle', Q, P, [1 / 9, 0]); a.do('circle', P, P, [10 / 9, 0]); a.ink(ring(P, 10 / 9)); a.do('circle', [0, 1], P, Q); a.do('circle', [0, -1], SAME);
  a.do('line', P, deg(30)); a.do('circle', [0, 1], [0, 1], deg(210)); a.do('mid', P, D); a.do('mid', P, [0, D[1] / 2]); a.do('circle', P, P, [0, D[1] / 4]);
  a.do('circle', Q, P, [2 / 9, 0]); a.do('circle', P, P, [11 / 9, 0]); a.do('line', [0, 11 / 9], deg(30, hub));
  const T = a.s.crosses.filter((p) => p.y > 0.9 && p.x > 1e-6 && Math.abs(Math.hypot(p.x, p.y) - 1) < 1e-9).sort((u, v) => u.x - v.x)[0]; // 星臂的边碰到内圈的地方
  a.do('cross', [T.x, T.y]); a.ink(seg(deg(30, hub), [T.x, T.y])); a.ink(arc(P, 30, (Math.atan2(T.y, T.x) * 180) / Math.PI)); a.do('mirror', deg(30, 0.4)); a.do('rotate', P, 3);
  return alike(a, 'logo/benz');
});
test('已经有的不再画一遍', () => {
  const a = sheet(); a.do('circle', P, P, Q); a.do('circle', Q, SAME);
  assert.match(a.do('circle', P, SAME), /已经画过/); assert.match(a.do('circle', P, Q, P), /已经画过/); a.do('line', P, Q); assert.match(a.do('line', Q, P), /已经画过/);
  a.do('mid', P, Q); assert.match(a.do('mid', Q, P), /就是 A/); a.do('bisect', P, Q); assert.match(a.do('bisect', UP, LOW), /已经画过/); assert.match(a.do('perp', [0.3, 0], [0.5, 0]), /已经画过/);
  assert.match(a.do('divide', P, Q, 2), /都已经有了/); a.do('divide', P, Q, 4); assert.match(a.text, /^\w+, _, \w+ = divide\(P, Q, 4\)$/m); assert.match(a.do('line', P, P), /刚点过/);
});
test('还不能用的动作，说得出缺什么', () => {
  const a = sheet(); for (const name of Object.keys(ACTS)) assert.strictEqual(!!a.why(name), ['cross', 'ink', 'perp', 'mirror', 'rotate'].includes(name), name);
  a.do('circle', P, P, Q); a.ink(ring(P)); assert(a.why('mirror')); assert.match(a.do('rotate', Q), /还转不了/); a.do('line', P, Q); assert.match(a.do('mirror', [0.3, 0]), /本来就是对称的/);
});
test('垂线：线上线外自己分；代表直线的两个点自己找，不够就取交点', () => {
  const a = sheet(); a.do('line', P, Q); a.do('perp', [0.4, 0], P); a.do('circle', P, P, Q); a.do('circle', Q, SAME); a.do('perp', [0.4, 0], UP);
  assert.match(a.text, /^b = perp_at\(P, Q, P\)$/m); assert.match(a.text, /^\w = perp_from\(P, Q, \w\)$/m); a.do('perp', [0, 0.3], UP); assert.match(a.text, /^\w = perp_from\(P, \w, \w\)$/m);
});
test('同一对线的两个交点先后取，写在一行里', () => {
  const a = sheet(); a.do('circle', P, P, Q); a.do('circle', Q, SAME); a.do('cross', LOW); assert.match(a.text, /^_, A = meet\(a, b\)$/m);
  a.do('line', P, Q); a.do('cross', UP); assert.match(a.text, /^B, A = meet\(a, b\)$/m);
});
test('描边：挨着的合成一笔，再点擦掉，中间擦掉分成两笔，全描上就是整个圆', () => {
  const a = sheet(); a.do('line', P, Q); a.do('divide', P, Q, 4);
  a.do('ink', [0.1, 0]); a.do('ink', [0.6, 0]); assert.deepStrictEqual(strokes(a), ['stroke segment(a, P, A)', 'stroke segment(a, B, C)']);
  a.do('ink', [0.3, 0]); assert.deepStrictEqual(strokes(a), ['stroke segment(a, P, C)']);
  a.do('ink', [0.3, 0]); assert.deepStrictEqual(strokes(a), ['stroke segment(a, P, A)', 'stroke segment(a, B, C)']);
  const c = a.s.curves[0]; a.write('ink', [{ c, chosen: new Set([0, 1, 2, 3]) }]); assert.deepStrictEqual(strokes(a), ['stroke segment(a, P, Q)']); // 顺着滑过去，几段一起
  a.write('ink', [{ c: a.s.curves[0], chosen: new Set([0, 1, 2, 3]) }]); assert.deepStrictEqual(strokes(a), []);
  const b = sheet(); b.do('circle', P, P, Q); b.do('circle', Q, SAME); assert(!b.ask('ink').side); b.do('ink', Q); assert.match(b.text, /^stroke arc\(a, B, A\)$/m);
  assert.strictEqual(b.ask('ink').side.label, '整个圆'); b.do('ink', '整个圆'); assert.deepStrictEqual(strokes(b), ['stroke a']); b.do('ink', Q); assert.deepStrictEqual(strokes(b), ['stroke arc(a, A, B)']);
});
/* 手指沿着 marks 这几笔一路滑过去。一个单位 px 像素；off：整体偏这么多像素，方向随便；sway：慢慢地晃；每隔 every 像素报一次位置 */
const slide = (s, marks, px, how) => trace.traced(glide(s, marks, px, how), s, px);
function glide(s, marks, px, { off = 0, sway = 0, every = 6, rnd = Math.random } = {}) {
  const at = (m, t) => (m.shape === 'segment' ? { x: m.a.x + (m.b.x - m.a.x) * t, y: m.a.y + (m.b.y - m.a.y) * t } : { x: m.x + m.r * Math.cos(m.from + m.sweep * t), y: m.y + m.r * Math.sin(m.from + m.sweep * t) });
  const long = (m) => (m.shape === 'segment' ? aim.gap(m.a, m.b) : m.r * Math.abs(m.sweep)), turn = rnd() * 6.283, a = rnd() * 6.283, b = rnd() * 6.283;
  let w = null, gone = 0;
  for (const m of marks) for (let i = 0, n = Math.ceil((long(m) * px) / every); i <= n; i++) {
    const q = at(m, i / n); gone += every;
    const p = { x: q.x + (off * Math.cos(turn) + sway * Math.sin(gone / 19 + a)) / px, y: q.y + (off * Math.sin(turn) + sway * Math.sin(gone / 23 + b)) / px };
    if (w) trace.step(w, s, p, px); else w = trace.start(s, p, px);
  }
  return w;
}
const back = (m) => (m.shape === 'segment' ? { ...m, a: m.b, b: m.a } : { ...m, from: m.from + m.sweep, sweep: -m.sweep }); // 倒着走
test('描边：顺着轮廓滑过去，拐到别的线上也接着算', () => {
  let seed = 7, exact = 0, near8 = 0, all = 0;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const name of ['vesica', 'flower', 'logo/chrome', 'logo/chanel', 'logo/benz', 'gaigong/sharingan']) {
    const full = check(example(name)), lines = full.lines.slice();
    for (const u of draft.read(full.lines.join('\n')).filter(draft.isInk)) lines.fill('', u.from - 1, u.to); // 只留作图，描边重新来
    const s = aim.survey(check(lines.join('\n'))), cut = s.curves.flatMap((c) => aim.pieces(s, c).map((q) => ({ c, m: aim.pieceMark(q) })));
    const marks = full.strokes.filter((k) => k.shape !== 'circle').map((k) => aim.shapeOf(full, k));
    const head = (m) => (m.shape === 'segment' ? m.a : { x: m.x + m.r * Math.cos(m.from), y: m.y + m.r * Math.sin(m.from) }), tail = (m) => head(back(m));
    marks.forEach((m, i) => { // 从这一笔开始，往后接首尾相连的，最多四笔
      const chain = [m], left = marks.filter((_, k) => k !== i);
      for (let next; chain.length < 4 && (next = left.findIndex((q) => near(head(q), tail(chain.at(-1))) || near(tail(q), tail(chain.at(-1))))) >= 0;) { const [q] = left.splice(next, 1); chain.push(near(head(q), tail(chain.at(-1))) ? q : back(q)); }
      const plain = chain.map((q) => (q.sweep < 0 ? back(q) : q)), want = cut.filter((q) => aim.drawn(q.m, plain)), short = Math.min(...want.map(({ m: q }) => (q.shape === 'segment' ? aim.gap(q.a, q.b) : q.r * q.sweep)));
      if (!plain.every((q) => aim.drawn(q, want.map((x) => x.m)))) return; // 这几笔凑不成整段，用户也没法单独描出来
      const same = (run) => { const got = run.flatMap(({ c, chosen }) => [...chosen].map((k) => aim.pieceMark(aim.pieces(s, c)[k]))); return got.length === want.length && got.every((q) => aim.drawn(q, plain)); };
      const px = Math.max(85, 45 / short);         // 太小的要先放大，人也是这样
      for (let k = 0; k < 6; k++) { all++; exact += same(slide(s, chain, px, { every: 3 + 5 * k, rnd })); near8 += same(slide(s, chain, px, { off: 8 * rnd(), sway: 2, every: 3 + 3 * k, rnd })); }
    });
  }
  assert.strictEqual(exact, all); assert(near8 > 0.93 * all, `${near8} / ${all}`); return `${all} 趟，手指偏几个像素时认对 ${((100 * near8) / all).toFixed(0)}%`;
});
test('描边：一趟滑过几条线算一笔；再滑一遍擦掉；有没描的就只描不擦；按错了滑到对的线上', () => {
  const a = sheet(); a.do('circle', P, P, Q); a.do('circle', Q, SAME); const right = arc(P, -60, 60), left = arc(Q, 120, 240), run = (...m) => slide(a.s, m, 110);
  a.write('ink', run(right, left)); assert.deepStrictEqual(steps(a.text).slice(2), ['A, B = meet(a, b)', 'stroke arc(a, B, A)', 'stroke arc(b, A, B)']);
  assert(ACTS.ink.erases(a.facts(run(right, left)))); a.write('ink', run(back(left), back(right))); assert.deepStrictEqual(strokes(a), []);
  a.do('ink', Q); assert(!ACTS.ink.erases(a.facts(run(right, left)))); a.write('ink', run(right, left)); assert.deepStrictEqual(strokes(a), ['stroke arc(a, B, A)', 'stroke arc(b, A, B)']);
  const [one, ...more] = slide(a.s, [seg([-1, 0.1], [-0.05, 0.1]), arc(Q, 174, 200)], 110); assert(!more.length && one.c.name === 'b'); // 先按在圆 a 最左边，再滑到圆 b 上
  const c = sheet(); c.do('line', P, Q); c.do('perp', [0.4, 0], P); assert.deepStrictEqual(slide(c.s, [seg([0, 0.3], [0, 0.9])], 110), []); // 这条垂线上只有一个点，没有哪一段可描
});
test('直线不止画它的那两个点之间：延长出去，和外面的圆交叉的地方也能断开、能当点用', () => {
  const a = sheet(), far = [-0.5, -H]; a.do('circle', P, P, Q); a.do('circle', Q, SAME); a.do('line', UP, P); a.do('ink', [-0.25, -H / 2]);
  assert.strictEqual(a.r.strokes.length, 1); assert.deepStrictEqual(a.r.strokes[0].ends.map((id) => near(a.r.objects[id], { x: far[0], y: far[1] })).sort(), [false, true]);
  assert(a.at(...far)); a.do('circle', far, SAME); assert.strictEqual(a.s.curves.length, 4);
});
test('描边：停在挨着的两个交点旁边，就问是哪一个；停住看清楚了、旁边没有别的，都不问', () => {
  const a = sheet('A, B, C = divide(P, Q, 4)\na = circle(P, Q)\nb = circle(Q, P)\nc = circle(P, C)\nD, _ = meet(a, b)\ne = circle(D, P)\nE, _ = meet(c, e)\nf = line(E, P)\n'), px = 155; // 香奈儿画到一半：切口的直线和外圈相交，22 像素外还有一个交点
  const f = a.s.curves.at(-1), F = aim.meets(f, a.s.curves[0]).sort((u, v) => v.y - u.y)[0], to = (Math.atan2(F.y, F.x) * 180) / Math.PI, w = glide(a.s, [arc(P, 60, to - 3)], px), run = trace.unsure(w, a.s, px);
  const q = ACTS.ink.ask(a.facts([run])); assert.match(q.text, /描到哪个交点/); assert.strictEqual(q.look.length, 2); assert.strictEqual(ACTS.ink.ask(a.facts([run, q.look[0]])), null);
  const ends = q.look.map((X) => { const [{ c, chosen }] = run.cut([X]), last = aim.pieces(a.s, c)[Math.max(...chosen)]; assert(near(last.b, X)); return X; });
  assert(ends.some((X) => near(X, F)) && ends.some((X) => near(X, { x: -0.5, y: H })));
  assert.strictEqual(trace.unsure(w, a.s, px, undefined, true), null); a.write('ink', [run, ends.find((X) => near(X, F))]); assert(a.at(F.x, F.y)); assert.match(strokes(a)[0], /^stroke arc\(a, D, \w\)$/);
  const b = sheet(); b.do('circle', P, P, Q); b.do('circle', Q, SAME); assert.strictEqual(trace.unsure(glide(b.s, [arc(P, -55, 55)], px), b.s, px), null);
});
test('对称、旋转：不想要的点掉；搬过来的不能单独擦', () => {
  const a = sheet(); a.do('circle', P, P, Q); a.do('circle', Q, SAME); a.do('line', P, Q); a.do('line', UP, LOW); a.do('ink', deg(30)); a.do('ink', [0.5, 0.4]); a.do('ink', [0.5, -0.4]);
  assert.match(a.do('mirror', [0.3, 0], [0.5, 0.4]), /还在原处/); a.do('ink', [0.5, -0.4]);
  const before = strokes(a); assert.strictEqual(before.length, 2); a.do('mirror', [0.3, 0], [0.5, 0.4]);
  assert.deepStrictEqual(strokes(a), [before[1]]); assert.match(a.text, /mirror\(c\) \{\n {2}stroke arc\(a, \w, \w\)\n\}/); assert.match(a.do('ink', deg(30)), /搬过来的/);
});
test('撤到最后一句：块整个去掉，去完了只剩标题', () => {
  let n = 0;
  for (let t = example('logo/chrome'); t !== null; t = draft.dropLast(t)) { n++; assert.notStrictEqual(check(t).status, 'reject', t); }
  assert(!/mirror|rotate|\}/.test(draft.dropLast('// 名字\na = circle(P, Q)\n\nrotate(P, Q, A) {\n  stroke a\n}')));
  assert.strictEqual(draft.dropLast('// 给图形起个名字\na = circle(P, Q)'), '// 给图形起个名字\n'); return `${n} 句`;
});
test('随便点：没说不行的，都画得成', () => {
  let seed = 20261229, n = 0, asked = 0, refused = 0;
  const rnd = (k) => (seed = (seed * 48271) % 2147483647) % k, pick = (list) => list[rnd(list.length)];
  const choices = (q, s) => [...(q.keys ?? []).map((k) => k.it), ...(q.side ? [q.side.it] : []), ...(q.tap === 'point' ? [...s.points, ...s.crosses] : q.tap === 'cross' ? s.crosses : q.tap === 'line' ? s.curves.filter((c) => c.type === 'line')
    : q.tap === 'piece' ? s.curves.filter((c) => aim.pieces(s, c).length).map((c) => { const m = aim.pieces(s, c).length, from = rnd(m), many = 1 + rnd(3); return { c, chosen: new Set(Array.from({ length: Math.min(many, m) }, (_, i) => (c.type === 'circle' ? (from + i) % m : Math.min(m - 1, from + i)))) }; }) : [])];
  for (let round = 0; round < 14; round++) {
    const a = sheet();
    for (let i = 0; i < 12; i++) {
      const name = pick(Object.keys(ACTS).filter((x) => !a.why(x))), said = [];
      let q = a.ask(name), no = '';
      while (q && !q.go && !no) { asked++; const it = pick(choices(q, a.s)); no = it === undefined ? '没得选' : q.why?.(it) || ''; if (!no) { said.push(...[it].flat()); q = a.ask(name, said); } }
      if (!no && !q) no = ACTS[name].refuse?.(a.facts(said)) || '';
      if (no) { refused++; continue; }
      const chosen = q && new Set(ACTS[name].choose(a.facts(said)));
      if (chosen) { assert(chosen.size, `${name} 没有可搬的`); if (chosen.size > 1 && rnd(2)) chosen.delete([...chosen][0]); }
      a.write(name, said, chosen); n++;
    }
  }
  return `${n} 笔，答了 ${asked} 个问题，${refused} 次说不行`;
});
console.log(bad ? `\n${bad} 项没通过` : '\n全部通过');
process.exitCode = bad ? 1 : 0;
