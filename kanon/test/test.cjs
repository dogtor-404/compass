/* 在项目根目录运行：node kanon/test/test.cjs [只跑名字含这几个字的测试] */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const K = require('../checker.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const LIB = JSON.parse(read('lib/index.json')).map((name) => ({ name, text: read(`lib/${name}`) }));
const run = (src, opt) => K.check(src, LIB, opt);

const tests = [];
const test = (name, f) => tests.push([name, f]);
const passes = (src, opt) => {
  const r = run(src, opt);
  assert.strictEqual(r.status, 'pass', K.report(r));
  replay(r);
  return r;
};
const at = (r, name) => r.objects[r.names[name]];
const near = (a, b, msg) => assert(Math.abs(a - b) < 1e-12, `${msg || ''} ${a} ≠ ${b}`);

// 旁证：不用检查器的精确数，只拿它输出的小数坐标，按五条基本操作重新核对每一步
function replay(r) {
  const known = new Set([0, 1]), O = r.objects, hyp = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const off = (p, c) => (c.type === 'circle' ? hyp(p, c) - c.r
    : ((p.x - c.x) * c.dy - (p.y - c.y) * c.dx) / Math.hypot(c.dx, c.dy));
  for (const s of r.steps) {
    for (const i of s.uses) assert(known.has(i), `第 ${s.line} 行用了还没作出来的对象`);
    const u = s.uses.map((i) => O[i]);
    if (s.op === 'line') {
      assert(u.length === 2 && u.every((p) => p.type === 'point') && hyp(u[0], u[1]) > 1e-9);
      u.forEach((p) => assert(Math.abs(off(p, O[s.made[0]])) < 1e-9));
    } else if (s.op === 'circle') {
      const c = O[s.made[0]], [A, B] = u.length === 3 ? u.slice(1) : u;
      assert(u.every((p) => p.type === 'point') && hyp(c, u[0]) < 1e-12);
      assert(Math.abs(c.r - hyp(A, B)) < 1e-9 && c.r > 1e-9);
    } else if (s.op === 'meet') {
      assert(u.length === 2 && u.every((c) => c.type !== 'point'));
      for (const i of s.made) for (const c of u) assert(Math.abs(off(O[i], c)) < 1e-9, `第 ${s.line} 行的交点不在线上`);
    } else if (s.op === 'stroke') {
      assert(s.made.length === 0);
      u.slice(1).forEach((p) => assert(Math.abs(off(p, u[0])) < 1e-9));
    } else assert(s.op === 'assert' && s.ok);
    s.made.forEach((i) => known.add(i));
  }
  assert.strictEqual(known.size, O.length, '有对象没有来历');
}

test('示例：鱼膘形', () => {
  const r = passes(read('examples/vesica.kn'));
  assert.deepStrictEqual([r.stats.lines, r.stats.circles, r.stats.strokes, r.stats.steps], [0, 2, 2, 5]);
  near(at(r, 'C').y, Math.sqrt(3) / 2, 'C 在上'); near(at(r, 'D').y, -Math.sqrt(3) / 2, 'D 在下');
  const [s] = r.strokes; // 能从弧追到母圆、圆心、端点和源码行
  assert.strictEqual(s.line, 6);
  assert.strictEqual(r.objects[s.on].name, 'a');
  assert.strictEqual(r.objects[r.objects[s.on].from[0]].name, 'P');
  assert.deepStrictEqual(s.ends.map((i) => r.objects[i].name), ['D', 'C']);
});
test('示例：中垂线', () => { const r = passes(read('examples/bisector.kn')); near(at(r, 'M').x, 0.5); near(at(r, 'M').y, 0); });
test('示例：六瓣花', () => { const r = passes(read('examples/flower.kn')); assert.deepStrictEqual([r.stats.circles, r.stats.strokes], [7, 7]); });
test('示例：三等分', () => { const r = passes(read('examples/trisect.kn')); near(at(r, 'S').x, 1 / 3); near(at(r, 'T').x, 2 / 3); });
test('示例：OpenAI 标志，只写六分之一的 9 笔，转出 54 笔', () => {
  const r = passes(read('examples/openai.kn'));
  assert.deepStrictEqual([r.strokes.filter((s) => s.of === undefined).length, r.strokes.length], [9, 54]);
});
test('示例：盖工《古法画图》，都通过，而且每个对象都有画图用的坐标', () => {
  for (const id of ['three-centre-arch', 'cordoba-arch', 'umbrella', 'biohazard', 'nautilus', 'gothic-window', 'sharingan', 'mangekyo', 'eternal', 'batman', 'batman-ellipse']) {
    const r = passes(read(`examples/gaigong/${id}.kn`));
    assert(r.objects.every((o) => Number.isFinite(o.x) && Number.isFinite(o.y)), id);
  }
});

const bad = read('test/rejects.txt').split(/^=== /m).slice(1).map((s) => {
  const i = s.indexOf('\n'), [name, line, msg] = s.slice(0, i).split('|').map((x) => x.trim());
  return { name, line: Number(line), msg, src: s.slice(i + 1) };
});
for (const b of bad) {
  test(`错误稿：${b.name}`, () => {
    const r = run(b.src);
    assert.strictEqual(r.status, 'reject', K.report(r));
    assert.strictEqual(r.problems.length, 1, K.report(r));
    assert.strictEqual(r.problems[0].line, b.line, K.report(r));
    assert(r.problems[0].message.includes(b.msg), K.report(r));
  });
}

test('库：垂线、平行线', () => {
  const r = passes(`a = circle(P, Q)
b = circle(Q, P)
C, D = meet(a, b)
l = line(P, Q)
m = perp_at(P, Q, P)
n = perp_from(P, Q, C)
k = perp_from(P, Q, D)
s = parallel_line(P, Q, C)
t = parallel_line(P, Q, D)
assert perp(l, m)
assert perp(l, n)
assert on(P, m)
assert on(D, n)
assert parallel(l, s)
assert parallel(s, t)
assert on(C, s)
assert tangent(m, b)`);
  near(at(r, 'm').dx, 0);
});
// 每个库函数至少一个该通过、一个该拒绝的例子。X 和 P 重合，M 是 PQ 的中点，在直线 PQ 上
const LIB_BASE = `a = circle(P, Q)
b = circle(Q, P)
C, D = meet(a, b)
l = line(P, Q)
X, E = meet(l, b)
M = midpoint(P, Q)
`;
const LIB_CASES = {
  bisector: { pass: 'm = bisector(P, Q)\nassert on(C, m)\nassert perp(l, m)', reject: ['m = bisector(P, X)'] },
  midpoint: { pass: 'N = midpoint(P, E)\nassert dist(P, N) == 1', reject: ['N = midpoint(P, X)'] },
  perp_at: { pass: 'm = perp_at(P, Q, E)\nassert perp(l, m)\nassert on(E, m)', reject: ['m = perp_at(P, X, Q)'] },
  perp_from: { pass: 'm = perp_from(P, E, C)\nassert perp(l, m)\nassert on(M, m)', reject: ['m = perp_from(P, Q, M)', 'm = perp_from(P, Q, P)'] },
  parallel_line: { pass: 'm = parallel_line(P, Q, C)\nassert parallel(l, m)\nassert on(C, m)', reject: ['m = parallel_line(P, Q, M)', 'm = parallel_line(P, Q, Q)'] },
  rotate60: { pass: 'N = rotate60(P, Q)\nassert dist(N, D) == dist(C, D)', reject: ['N = rotate60(P, X)'] },
  reflect: { pass: 'N = reflect(P, Q, C)\nassert dist(C, N) == dist(C, D)', reject: ['N = reflect(P, Q, M)', 'N = reflect(P, X, C)', 'N = reflect(P, Q, Q)'] },
  translate_at: { pass: 'N = translate_at(P, Q, Q)\nassert dist(P, N) == 2', reject: ['N = translate_at(P, Q, C)', 'N = translate_at(P, X, Q)'] },
  translate_from: { pass: 'N = translate_from(P, Q, C)\nassert dist(C, N) == 1\nassert dist(Q, N) == 1', reject: ['N = translate_from(P, Q, Q)'] },
};
test('库：每个函数都有该通过和该拒绝的例子', () => {
  const defs = LIB.flatMap((f) => [...f.text.matchAll(/^def (\w+)/gm)].map((m) => m[1]));
  assert.deepStrictEqual(Object.keys(LIB_CASES).sort(), defs.sort(), '库里的函数和测试例子对不上');
  for (const [fn, c] of Object.entries(LIB_CASES)) {
    passes(LIB_BASE + c.pass);
    for (const src of c.reject) assert.strictEqual(run(LIB_BASE + src).status, 'reject', `${fn}：${src}`);
  }
});
test('库：点换次序、换到另一侧，位置仍然对', () => {
  const S = Math.sqrt(3) / 2;
  const xy = { P: [0, 0], Q: [1, 0], C: [0.5, S], D: [0.5, -S], M: [0.5, 0], E: [2, 0] };
  const same = (r, name, x, y) => { near(at(r, name).x, x, name); near(at(r, name).y, y, name); };
  const names = Object.keys(xy);
  let n = 0;
  for (const A of names) for (const B of names) {
    if (A === B) continue;
    const [ax, ay] = xy[A], [dx, dy] = [xy[B][0] - ax, xy[B][1] - ay];
    let r = passes(`${LIB_BASE}N = rotate60(${A}, ${B})`);
    same(r, 'N', ax + dx / 2 - S * dy, ay + S * dx + dy / 2);
    for (const X0 of names) {
      const [x, y] = xy[X0], cross = dx * (y - ay) - dy * (x - ax), on = Math.abs(cross) < 1e-9;
      const call = on
        ? `m = perp_at(${A}, ${B}, ${X0})\nT = translate_at(${A}, ${B}, ${X0})`
        : `m = perp_from(${A}, ${B}, ${X0})\nT = translate_from(${A}, ${B}, ${X0})\ns = parallel_line(${A}, ${B}, ${X0})\nR = reflect(${A}, ${B}, ${X0})\nassert parallel(k, s)\nassert on(${X0}, s)`;
      r = passes(`${LIB_BASE}k = line(${A}, ${B})\n${call}\nassert perp(k, m)\nassert on(${X0}, m)`);
      same(r, 'T', x + dx, y + dy);
      if (!on) { const t = (2 * cross) / (dx * dx + dy * dy); same(r, 'R', x + t * dy, y - t * dx); }
      n++;
    }
  }
  assert.strictEqual(n, 180);
});
test('库文件写错时直接抛出，说明是哪个文件哪一行', () => {
  const load = (...fs2) => () => K.check('', fs2.map(([name, text]) => ({ name, text })));
  const f = 'def f(A, B) {\n  l = line(A, B)\n  return l\n}\n';
  load(['a.kn', f], ['b.kn', 'def g(A, B) {\n  l = f(A, B)\n  return l\n}'])();
  assert.throws(load(['b.kn', 'def g(A, B) {\n  l = f(A, B)\n  return l\n}'], ['a.kn', f]), /b\.kn 第 2 行/);
  assert.throws(load(['a.kn', f], ['b.kn', f]), /b\.kn 第 1 行 函数 f/);
  assert.throws(load(['a.kn', 'l = line(P, Q)']), /a\.kn 第 1 行 库文件里只能写 def/);
});
test('示例三等分和 divide 给出同样的点', () => {
  const r = passes(`${read('examples/trisect.kn')}\nU, V = divide(P, Q, 3)\nassert dist(P, S) == dist(P, U)\nassert dist(P, T) == dist(P, V)`);
  near(at(r, 'S').x, at(r, 'U').x);
});
test('库：divide 2 到 20 份', () => {
  for (let n = 2; n <= 20; n++) {
    const names = Array.from({ length: n - 1 }, (_, i) => `T${i + 1}`);
    const r = passes(`${names.join(', ')} = divide(P, Q, ${n})`);
    names.forEach((t, i) => near(at(r, t).x, (i + 1) / n));
  }
});

test('交点顺序', () => {
  const r = passes(`a = circle(P, Q)
b = circle(Q, P)
C, D = meet(a, b)
E, F = meet(b, a)
l = line(P, Q)
k = line(Q, P)
G, H = meet(l, a)
I, J = meet(a, k)`);
  assert(at(r, 'C').y > 0 && at(r, 'E').y < 0, '圆和圆：从第一个圆心看第二个，先左后右');
  near(at(r, 'G').x, -1); near(at(r, 'H').x, 1); near(at(r, 'I').x, 1); near(at(r, 'J').x, -1);
});

test('断言：每种关系都有成立和不成立的例子', () => {
  const base = `a = circle(P, Q)
b = circle(Q, P)
C, D = meet(a, b)
l = line(P, Q)
k = line(Q, P)
s = parallel_line(P, Q, C)
u = line(P, C)
v = perp_at(P, Q, Q)
_, E = meet(l, b)
c = circle(E, Q)
d = circle(P, E)
M = midpoint(P, Q)
e = circle(M, P)
`;
  const yes = ['parallel(l, s)', 'perp(l, v)', 'tangent(v, a)', 'tangent(a, v)', 'tangent(a, c)', 'tangent(b, d)',
    'tangent(e, a)', 'on(C, a)', 'on(E, l)', 'dist(P, E) == 2', '2 * dist(P, M) == dist(P, Q)', '2 * dist(P, Q) == dist(P, E)'];
  const no = ['parallel(l, k)', 'parallel(l, u)', 'perp(l, u)', 'tangent(l, a)', 'tangent(u, b)', 'tangent(a, b)',
    'tangent(a, a)', 'tangent(e, d)', 'on(C, l)', 'on(P, a)', 'dist(P, E) == 3', 'dist(P, M) == dist(P, Q)'];
  passes(base + yes.map((x) => `assert ${x}`).join('\n'));
  const r = run(base + no.map((x) => `assert ${x}`).join('\n'));
  assert.deepStrictEqual(r.problems.map((p) => p.message), no.map((x) => `断言不成立：${x}`));
  for (const x of ['tangent(l, u)', 'perp(l, a)', 'parallel(a, b)']) assert.strictEqual(run(`${base}assert ${x}`).status, 'reject');
});

const PENTAGON = `a = circle(P, Q)
l = line(P, Q)
v = perp_at(P, Q, P)
B, _ = meet(v, a)
L, _ = meet(l, a)
M = midpoint(P, L)
c = circle(M, B)
_, E = meet(l, c)
d = circle(B, E)
V1, _ = meet(a, d)
e = circle(V1, B)
V2, _ = meet(a, e)
f = circle(V2, V1)
V3, _ = meet(a, f)
g = circle(V3, V2)
V4, _ = meet(a, g)
assert dist(V4, B) == dist(B, V1)
assert dist(B, V2) == dist(V1, V3)
assert dist(V1, V3) == dist(V4, V1)
`;
test('正五边形：五条边、对角线都相等', () => { passes(PENTAGON); });
test('假的正五边形：边长换成差一点的长度就被拒绝', () => {
  // 用 3/5 代替 (√5−1)/2 ≈ 0.618，边长只差不到 1%
  const r = run(PENTAGON.replace('_, E = meet(l, c)', 'X1, X2, E, X4 = divide(P, Q, 5)'));
  assert.strictEqual(r.status, 'reject');
  assert(r.problems.every((p) => p.message.startsWith('断言不成立')), K.report(r));
});

const HEPTADECAGON = `def bisect_at(O, A, B) {
  m = line(O, B)
  c = circle(O, A)
  _, V = meet(m, c)
  n = bisector(A, V)
  l = line(A, B)
  X = meet(n, l)
  return X
}
a = circle(P, Q)
l = line(P, Q)
v = perp_at(P, Q, P)
B, _ = meet(v, a)
N = midpoint(P, B)
J = midpoint(P, N)
E1 = bisect_at(J, P, Q)
E = bisect_at(J, P, E1)
h = perp_at(J, E, J)
G = meet(h, l)
F = bisect_at(J, G, E)
O2 = midpoint(Q, F)
k = circle(O2, Q)
K, _ = meet(v, k)
c = circle(E, K)
N5, N3 = meet(l, c)
p3 = perp_at(P, Q, N3)
p5 = perp_at(P, Q, N5)
V3, _ = meet(p3, a)
V5, _ = meet(p5, a)
`;
test('正十七边形：第 3、5 个顶点的位置', () => {
  const t = Date.now(), r = passes(HEPTADECAGON);
  for (const i of [3, 5]) {
    near(at(r, `V${i}`).x, Math.cos((2 * Math.PI * i) / 17)); near(at(r, `V${i}`).y, Math.sin((2 * Math.PI * i) / 17));
  }
  r.note = `${r.stats.roots} 层平方根，运算量 ${r.stats.work}，${Date.now() - t} ms`;
  return r.note;
});

test('近似得再像也不算相等', () => {
  // √3 的渐近分数：q·√3 和 p 越来越接近，但永远不等
  let p = 2n, q = 1n;
  const base = 'a = circle(P, Q)\nb = circle(Q, P)\nC, D = meet(a, b)\n';
  for (let i = 0; i < 120; i++) {
    [p, q] = [2n * p + 3n * q, p + 2n * q];
    if (i % 10) continue;
    const r = run(`${base}assert ${q} * dist(C, D) == ${p}`);
    assert.strictEqual(r.status, 'reject', `${p}/${q}`);
  }
  return `最后一个分数有 ${String(p).length} 位`;
});
test('离得再近也不是同一个点', () => {
  // 对半取 60 次，X60 离 P 只有 2 的 60 次方分之一，但仍然能定出直线 PQ
  const lines = ['X1 = midpoint(P, Q)'];
  for (let i = 2; i <= 60; i++) lines.push(`X${i} = midpoint(P, X${i - 1})`);
  const src = `${lines.join('\n')}\nl = line(P, Q)\nk = line(P, X60)\nassert on(Q, k)\n`;
  const r = K.check(src, LIB);
  assert.strictEqual(r.status, 'pass', K.report(r));
  assert.strictEqual(run(`${src}assert dist(Q, X60) == 1`).status, 'reject');
});
test('叠了多层根号的近似也分得清', () => {
  const r = passes(PENTAGON), s = Math.sqrt(2.5 - Math.sqrt(5) / 2);
  const n = 10n ** 15n, m = BigInt(Math.round(s * 1e15));
  assert.strictEqual(run(`${PENTAGON}assert ${n} * dist(B, V1) == ${m}`).status, 'reject');
  near(Math.hypot(at(r, 'B').x - at(r, 'V1').x, at(r, 'B').y - at(r, 'V1').y), s);
});

test('精确数：和浮点对照，并验 √(x²) = |x|', () => {
  let seed = 7; // 固定种子，每次结果一样
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 60; round++) {
    const F = K.createField({ work: 1e7, depth: 4, bits: 4096 });
    const pool = [[F.ONE, 1], [F.rat(BigInt(rnd(9) - 4), BigInt(1 + rnd(5))), null]];
    pool[1][1] = F.toNumber(pool[1][0]);
    for (let i = 0; i < 14; i++) {
      const [x, u] = pool[rnd(pool.length)], [y, w] = pool[rnd(pool.length)], op = rnd(5);
      let z, t;
      if (op === 0) { z = F.add(x, y); t = u + w; } else if (op === 1) { z = F.sub(x, y); t = u - w; }
      else if (op === 2) { z = F.mul(x, y); t = u * w; } else if (op === 3) { if (F.isZero(y)) continue; z = F.div(x, y); t = u / w; }
      else { if (F.sign(x) <= 0 || F.depth() >= 3) continue; z = F.sqrt(x); t = Math.sqrt(u); assert(F.isZ(F.sub(F.sq(z), x))); }
      const got = F.toNumber(z);
      if (Math.abs(t) > 1e6) continue;
      assert(Math.abs(got - t) <= 1e-7 * Math.max(1, Math.abs(t)), `${got} ≠ ${t}`);
      pool.push([z, got]);
      const back = F.sqrt(F.sq(z)), before = F.depth();
      assert(F.isZ(F.sub(back, F.sign(z) < 0 ? F.neg(z) : z)), '√(x²) 应该等于 |x|');
      assert.strictEqual(F.depth(), before);
    }
  }
});

// 用普通三角函数算出每一笔该搬到哪里，再和检查器展开的结果逐笔比
function images(r, maps, flip) {
  const O = r.objects, id = (p) => p, f = (x) => (Math.round(x * 1e8) / 1e8 + 0).toFixed(7), xy = (p) => `${f(p.x)},${f(p.y)}`;
  const key = (s, T, turn) => {
    const o = O[s.on], e = s.ends.map((i) => xy(T(O[i])));
    if (s.shape === 'segment') e.sort(); else if (turn) e.reverse();
    return [s.shape, o.type === 'circle' ? `${xy(T(o))},${f(o.r)}` : '', ...e].join(' ');
  };
  const own = r.strokes.filter((s) => s.of === undefined);
  const want = [id, ...maps].flatMap((T) => own.map((s) => key(s, T, flip && T !== id)));
  assert.deepStrictEqual(r.strokes.map((s) => key(s, id)).sort(), [...new Set(want)].sort());
}
const spin = (r, o, n) => Array.from({ length: n - 1 }, (_, k) => (p) => {
  const t = (2 * Math.PI * (k + 1)) / n, c = Math.cos(t), s = Math.sin(t), x = p.x - at(r, o).x, y = p.y - at(r, o).y;
  return { x: at(r, o).x + c * x - s * y, y: at(r, o).y + s * x + c * y };
});
const flipped = (r, l) => (p) => {
  const L = at(r, l), x = p.x - L.x, y = p.y - L.y, t = (2 * (x * L.dx + y * L.dy)) / (L.dx ** 2 + L.dy ** 2);
  return { x: L.x + t * L.dx - x, y: L.y + t * L.dy - y };
};
test('块：mirror 搬到的位置对，重合的不重复描', () => {
  const r = passes(`a = circle(P, Q)
b = circle(Q, P)
C, D = meet(a, b)
l = line(P, C)
c = circle(D, Q)
E, F = meet(c, b)
mirror(l) {
  stroke arc(c, E, F)
  stroke arc(b, C, D)
  s = line(Q, D)
  stroke segment(s, Q, D)
  stroke b
  stroke a
}`);
  assert.strictEqual(r.strokes.length, 9, '圆 a 的圆心在轴上，对称后还是它自己');
  images(r, [flipped(r, 'l')], true);
  assert(r.names.s !== undefined, '块里的名字外面也能用');
});
test('块：套两层 mirror，四分之一拼成整个', () => {
  const r = passes(`a = circle(P, Q)
h = line(P, Q)
v = perp_at(P, Q, P)
T, _ = meet(v, a)
mirror(h) {
  mirror(v) {
    stroke arc(a, Q, T)
  }
}`);
  const h = flipped(r, 'h'), v = flipped(r, 'v'), ends = r.strokes.map((s) => s.ends.map((i) => r.objects[i]).map((p) => Math.round(Math.atan2(p.y, p.x) / Math.PI * 2 + 4) % 4));
  assert.deepStrictEqual(ends.sort().join(' '), '0,1 1,2 2,3 3,0'); // 四段都是逆时针，首尾相接
  near(h(v(at(r, 'Q'))).x, -1);
});
test('块：rotate 转 2、3、4、5、6 份，顺着转和倒着转都行', () => {
  const square = 'a = circle(P, Q)\nl = line(P, Q)\nv = perp_at(P, Q, P)\nB, _ = meet(v, a)\nK, _ = meet(l, a)\n';
  const hexagon = 'a = circle(P, Q)\nB = rotate60(P, Q)\nK = rotate60(P, B)\n';
  const unit = 'M = midpoint(P, Q)\nc = circle(Q, M)\nU, V = meet(a, c)\nstroke arc(c, U, V)\ns = line(M, U)\nstroke segment(s, M, U)\n';
  for (const [n, base, A, B] of [[2, square, 'Q', 'K'], [3, hexagon, 'Q', 'K'], [4, square, 'Q', 'B'], [6, hexagon, 'Q', 'B'], [6, hexagon, 'B', 'Q'], [5, PENTAGON, 'B', 'V1'], [5, PENTAGON, 'V1', 'B']]) {
    const r = passes(`${base}rotate(P, ${A}, ${B}) {\n${unit.replace(/\b([MUVcs])\b/g, 'x_$1').replace(/x_([MUV])/g, 'X_$1')}}`);
    assert.strictEqual(r.strokes.length, 2 * n);
    images(r, spin(r, 'P', n));
  }
});
test('块：mirror 套在 rotate 里，再套回来', () => {
  const r = passes(`a = circle(P, Q)
B = rotate60(P, Q)
l = line(P, Q)
rotate(P, Q, B) {
  mirror(l) {
    M = midpoint(P, B)
    c = circle(M, P)
    d = circle(Q, P)
    X, Y = meet(c, d)
    stroke arc(c, X, Y)
  }
}`);
  assert.strictEqual(r.strokes.length, 12);
  assert.strictEqual(r.strokes.filter((s) => s.of === undefined).length, 1);
  for (const s of r.strokes) { let k = s; while (k.of !== undefined) k = r.strokes[k.of]; assert.strictEqual(k.line, 10); } // 都能追到原来那一笔
});
test('块：搬过去的线和圆照实计数', () => {
  const src = 'a = circle(P, Q)\nb = circle(Q, P)\nC, D = meet(a, b)\nl = line(P, C)\n', one = passes(`${src}stroke b`), two = passes(`${src}mirror(l) {\n  stroke b\n}`);
  assert.deepStrictEqual([one.stats.circles, one.stats.steps], [2, 5]);
  assert.deepStrictEqual([two.stats.circles, two.stats.steps], [4, 9]); // 以 C 为圆心补一个圆，和 a 交出 Q 的像，再以它为圆心作圆、描边
});
test('结论是通过时，一定有坐标和条数', () => {
  // 额度刚好只够验算，画图用的坐标和统计不能因此缺掉
  const { work, roots } = passes(PENTAGON).stats, r = passes(PENTAGON, { limits: { work: work + 1, depth: roots } });
  assert(r.stats && r.objects.every((o) => Number.isFinite(o.x)));
});
test('超出计算上限报“无法判定”，不冒充通过或拒绝', () => {
  for (const limits of [{ work: 200 }, { depth: 1 }]) {
    const r = run(PENTAGON, { limits });
    assert.strictEqual(r.status, 'undecided', K.report(r));
    assert.strictEqual(r.complete, false);
  }
});
test('自己写的函数：可以调用、可以盖过库、看不到外面', () => {
  passes('def rhombus(A, B) {\n  a = circle(A, B)\n  b = circle(B, A)\n  C, D = meet(a, b)\n  return C, D\n}\nC, D = rhombus(P, Q)\nE, _ = rhombus(P, C)');
  const r = passes('def midpoint(A, B) {\n  l = line(A, B)\n  m = bisector(A, B)\n  X = meet(m, l)\n  return X\n}\nM = midpoint(P, Q)');
  near(at(r, 'M').x, 0.5);
  const x = run('def f(A) {\n  l = line(A, Q)\n  return l\n}\nl = f(P)');
  assert(x.problems[0].line === 2 && x.problems[0].message.includes('看不到外面的 Q'), K.report(x));
  const same = passes('def same(A, B) {\n  l = line(A, B)\n  return A\n}\nX = same(P, Q)');
  assert.strictEqual(same.objects[0].name, 'P');
});
test('函数里外同名互不影响，连调两次也不串', () => {
  // 外面先占用 midpoint、bisector 里面用到的全部名字，再调用
  const r = passes(`a = circle(P, Q)
b = circle(Q, P)
C, D = meet(a, b)
l = line(P, C)
m = line(Q, D)
A = midpoint(P, Q)
B = midpoint(Q, P)
M = midpoint(C, D)
assert dist(P, C) == 1
assert on(C, l)
assert on(D, m)
assert parallel(l, m)`);
  for (const n of ['A', 'B', 'M']) { near(at(r, n).x, 0.5); near(at(r, n).y, 0); }
  near(at(r, 'C').y, Math.sqrt(3) / 2);
  const leak = run('M = midpoint(P, Q)\nl2 = line(C, D)'); // C、D 只在 bisector 里面有
  assert(leak.problems[0].line === 2 && leak.problems[0].message.includes('C 还没有作出来'), K.report(leak));
});
test('点的名字不限 26 个', () => {
  const src = ['V1 = rotate60(P, Q)'];
  for (let i = 2; i <= 200; i++) src.push(`V${i} = rotate60(P, V${i - 1})`);
  const r = passes(`${src.join('\n')}\nassert dist(V200, Q) == dist(V2, Q)`);
  assert.strictEqual(Object.keys(r.names).length, 202);
});
test('函数里出错，同时指出稿子和函数里的行号', () => {
  const [p] = run('M = midpoint(P, Q)\nm = perp_from(P, Q, M)').problems;
  assert.strictEqual(p.line, 2);
  assert.deepStrictEqual([p.inner.fn, p.inner.src, LIB[0].text.split('\n')[p.inner.line - 1].trim()], ['perp_from', 'basic.kn', 'U, V = meet(c, d)']);
});
test('一次列出所有写错的行，不连带误报', () => {
  const r = run('a = circle(P, 1)\nC, D = meet(a, b)\nl = line(C, D)\nm = lin(P, Q)');
  assert.deepStrictEqual(r.problems.map((p) => p.line), [1, 2, 4], K.report(r));
});
test('中文输入法的标点也认', () => {
  passes('a ＝ circle（P，Q）　／／ 注释\nb = circle(Q， P)\r\nC，＿ = meet（a，b）');
});
test('空稿子通过，只有 P、Q', () => { assert.strictEqual(passes('').objects.length, 2); });
test('乱写的稿子只会被拒绝，不会让检查器崩溃', () => {
  const bits = ['P', 'Q', 'C', 'a', '_', 'line', 'circle', 'meet', 'dist', 'divide', 'def', 'return', 'stroke', 'arc',
    'assert', 'perp', 'on', '(', ')', ',', '=', '==', '{', '}', '*', '3', '0', '\n', '\n', ' '];
  let seed = 11;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 20000; i++) {
    const src = Array.from({ length: 1 + rnd(25) }, () => bits[rnd(bits.length)]).join(' ');
    assert(['pass', 'reject'].includes(run(src).status));
  }
});
test('同一份稿子每次结果完全一样', () => {
  assert.strictEqual(JSON.stringify(run(PENTAGON)), JSON.stringify(run(PENTAGON)));
});
test('没有 Node 的环境也能加载', () => {
  const box = vm.createContext({});
  vm.runInContext(read('checker.js'), box);
  box.src = read('examples/vesica.kn'); box.lib = LIB;
  assert.strictEqual(vm.runInContext('Kanon.check(src, lib).status', box), 'pass');
});

const only = process.argv[2] || '';
let failed = 0;
for (const [name, f] of tests.filter(([n]) => n.includes(only))) {
  const t = process.hrtime.bigint();
  try {
    const note = f();
    const ms = Number(process.hrtime.bigint() - t) / 1e6;
    console.log(`✓ ${name}${note ? `（${note}）` : ''}${ms > 200 ? `  ${ms.toFixed(0)} ms` : ''}`);
  } catch (e) {
    failed++;
    console.log(`✗ ${name}\n    ${String(e.message).split('\n').join('\n    ')}`);
  }
}
console.log(failed ? `\n${failed} 项没通过` : '\n全部通过');
process.exitCode = failed ? 1 : 0;
