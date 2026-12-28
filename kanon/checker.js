/* Kanon · 尺规作图语言的独立检查器
 *
 * check(稿子文本, 库) → { status, complete, problems, steps, objects, names, strokes, stats }
 *   库是按加载顺序排好的 [{ name, text }]，后面的文件可以用前面的函数
 *   status: 'pass' 通过 | 'reject' 拒绝 | 'undecided' 无法判定
 *
 * 语法和规则见 spec.md。这个文件不读文件、不联网、不看时间，浏览器和 Node 通用。
 * 所有判断都用精确数：有理数加若干层平方根。小数只用来给界面画图，不参与判断。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Kanon = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  class Reject extends Error {}
  class Undecided extends Error {}

  // ───────────────────────── 精确数 ─────────────────────────
  // 有理数 {k:0, n, d}；第 k 层的数 {k, a, b} 表示 a + b·√rad[k]，a、b、rad[k] 都在更低的层。
  // 可靠性：结构为零必然真为零；“不为零”和正负号必须由区间算出来才算数，算不出就报无法判定。

  function gcd(a, b) {
    if (a < 0n) a = -a;
    while (b) [a, b] = [b, a % b];
    return a;
  }

  function isqrt(n) {
    if (n < 2n) return n;
    let x = 1n << BigInt((n.toString(2).length + 1) >> 1);
    for (;;) {
      const y = (x + n / x) >> 1n;
      if (y >= x) return x;
      x = y;
    }
  }

  function createField(limits) {
    const ZERO = { k: 0, n: 0n, d: 1n };
    const ONE = { k: 0, n: 1n, d: 1n };
    const HALF = { k: 0, n: 1n, d: 2n };
    const rad = [null];
    const rootCache = [null];
    let work = 0, cap = limits.work;

    // 计算上限按运算量算，不看时间，这样快慢不同的机器结论一样。数字越长，一次运算算得越重。
    function tick(size = 0) {
      work += 1 + size + size * size / 2000;
      if (work > cap) throw new Undecided('算式太大，超出了计算上限');
    }
    const digits = (n) => (n < 0x100000000n && n > -0x100000000n ? 0 : n.toString(16).length);

    function rat(n, d = 1n) {
      if (d < 0n) { n = -n; d = -d; }
      if (d !== 1n) {
        tick(Math.max(digits(n), digits(d)));
        const g = gcd(n, d);
        if (g !== 1n) { n /= g; d /= g; }
      }
      return { k: 0, n, d };
    }

    const isZ = (x) => x.k === 0 && x.n === 0n;
    const mk = (k, a, b) => (isZ(b) ? a : { k, a, b });
    const hi = (x, k) => (x.k === k ? x.a : x);
    const lo = (x, k) => (x.k === k ? x.b : ZERO);

    function add(x, y) {
      if (isZ(x)) return y;
      if (isZ(y)) return x;
      tick();
      if (x.k === 0 && y.k === 0) { // 先约掉分母的公因子再加，数字短一半
        if (x.d === 1n && y.d === 1n) return { k: 0, n: x.n + y.n, d: 1n };
        tick(Math.max(digits(x.n) + digits(y.d), digits(x.d) + digits(y.d)));
        const g = gcd(x.d, y.d), u = x.d / g, n = x.n * (y.d / g) + y.n * u, h = gcd(n, g);
        return { k: 0, n: n / h, d: u * (y.d / h) };
      }
      const k = Math.max(x.k, y.k);
      return mk(k, add(hi(x, k), hi(y, k)), add(lo(x, k), lo(y, k)));
    }

    function neg(x) {
      return x.k === 0 ? { k: 0, n: -x.n, d: x.d } : { k: x.k, a: neg(x.a), b: neg(x.b) };
    }

    const sub = (x, y) => add(x, neg(y));

    function mul(x, y) {
      if (isZ(x) || isZ(y)) return ZERO;
      tick();
      if (x.k === 0 && y.k === 0) { // 交叉约分，乘完就是最简
        tick(Math.max(digits(x.n) + digits(y.n), digits(x.d) + digits(y.d)));
        const g = gcd(x.n, y.d), h = gcd(y.n, x.d);
        return { k: 0, n: (x.n / g) * (y.n / h), d: (x.d / h) * (y.d / g) };
      }
      const k = Math.max(x.k, y.k);
      const a1 = hi(x, k), b1 = lo(x, k), a2 = hi(y, k), b2 = lo(y, k);
      return mk(k,
        add(mul(a1, a2), mul(mul(b1, b2), rad[k])),
        add(mul(a1, b2), mul(b1, a2)));
    }

    const sq = (x) => mul(x, x);

    function inv(x) {
      if (isZ(x)) throw new Undecided('除数化简后为零，算不下去');
      if (x.k === 0) return x.n < 0n ? { k: 0, n: -x.d, d: -x.n } : { k: 0, n: x.d, d: x.n };
      const i = inv(sub(sq(x.a), mul(sq(x.b), rad[x.k])));
      return mk(x.k, mul(x.a, i), neg(mul(x.b, i)));
    }

    const div = (x, y) => mul(x, inv(y));

    // 区间：[下界, 上界]，都放大了 2^p 倍，向外取整。
    function ivRoot(k, p) {
      const c = rootCache[k];
      if (c && c.p === p) return c.v;
      const r = iv(rad[k], p), P = BigInt(p);
      const v = [isqrt((r[0] > 0n ? r[0] : 0n) << P), isqrt(r[1] << P) + 1n];
      rootCache[k] = { p, v };
      return v;
    }

    function iv(x, p) {
      if (x.k === 0) {
        const t = x.n << BigInt(p);
        let q = t / x.d;
        if (q * x.d === t) return [q, q];
        if (t < 0n) q -= 1n;
        return [q, q + 1n];
      }
      if (x.p === p) return x.v;
      tick(p >> 8);
      const P = BigInt(p), r = ivRoot(x.k, p), a = iv(x.a, p), b = iv(x.b, p);
      const m = [b[0] * r[0], b[0] * r[1], b[1] * r[0], b[1] * r[1]];
      let l = m[0], h = m[0];
      for (const t of m) { if (t < l) l = t; if (t > h) h = t; }
      x.p = p;
      x.v = [a[0] + (l >> P), a[1] - ((-h) >> P)];
      return x.v;
    }

    function sign(x) {
      if (x.k === 0) return x.n > 0n ? 1 : x.n < 0n ? -1 : 0;
      for (let p = 64; p <= limits.bits; p *= 2) {
        const v = iv(x, p);
        if (v[0] > 0n) return 1;
        if (v[1] < 0n) return -1;
      }
      throw new Undecided('两个数太接近，在计算上限内分不清是否相等');
    }

    const isZero = (x) => isZ(x) || sign(x) === 0;

    // 在现有的数里找 x 的平方根；找不到返回 null。
    function trySqrt(x, k) {
      tick();
      if (isZ(x)) return ZERO;
      if (k === 0) {
        if (x.n < 0n) return null;
        const a = isqrt(x.n), b = isqrt(x.d);
        return a * a === x.n && b * b === x.d ? { k: 0, n: a, d: b } : null;
      }
      if (sign(x) < 0) return null;
      if (x.k === k) {
        const s = trySqrt(sub(sq(x.a), mul(sq(x.b), rad[k])), k - 1);
        if (!s) return null;
        for (const t of [s, neg(s)]) {
          const u = trySqrt(mul(HALF, add(x.a, t)), k - 1);
          if (u && !isZ(u)) return mk(k, u, div(mul(HALF, x.b), u));
        }
        return null;
      }
      const same = trySqrt(x, k - 1);
      if (same) return same;
      const r = trySqrt(div(x, rad[k]), k - 1);
      return r && mk(k, ZERO, r);
    }

    function sqrt(x) {
      if (isZ(x)) return ZERO;
      const r = trySqrt(x, rad.length - 1);
      if (r && isZ(sub(sq(r), x))) return sign(r) < 0 ? neg(r) : r;
      if (rad.length > limits.depth) throw new Undecided('平方根套得太多，超出了计算上限');
      let coef = ONE;
      if (x.k === 0) { // √(n/d) = √(n·d)/d，再把小的平方因子提出来
        let m = x.n * x.d, c = 1n;
        for (let f = 2n; f < 100n; f++) while (m % (f * f) === 0n) { m /= f * f; c *= f; }
        coef = rat(c, x.d);
        x = rat(m);
      }
      rad.push(x);
      rootCache.push(null);
      return { k: rad.length - 1, a: ZERO, b: coef };
    }

    function toNumber(x) {
      const v = iv(x, 128);
      return Number(v[0] + v[1]) / 2 ** 129;
    }

    return { ZERO, ONE, rat, add, sub, neg, mul, sq, div, sqrt, sign, isZero, isZ, toNumber,
      depth: () => rad.length - 1, work: () => Math.round(work), refill: (n) => { work = 0; cap = n; } };
  }

  // ───────────────────────── 语法 ─────────────────────────

  const FULLWIDTH = { '（': '(', '）': ')', '，': ',', '＝': '=', '｛': '{', '｝': '}',
    '＿': '_', '＊': '*', '／': '/', '\u3000': ' ' };
  const PREDICATES = ['perp', 'parallel', 'tangent', 'on'];
  const RESERVED = new Set(['line', 'circle', 'meet', 'dist', 'divide', 'stroke', 'segment', 'arc',
    'assert', 'def', 'return', 'mirror', 'rotate', 'P', 'Q', ...PREDICATES]);
  const MAX_DIVIDE = 20;
  const MAX_TURN = 60;

  const isPoint = (n) => /^[A-Z]/.test(n);
  const isName = (t) => t !== undefined && /^[A-Za-z]/.test(t);
  const isInt = (t) => t !== undefined && /^\d/.test(t);

  function tokenize(text) {
    const out = [], re = /\s*(==|[=,(){}*]|[A-Za-z][A-Za-z0-9_]*|_|\d+)/y;
    text = text.trimEnd();
    while (re.lastIndex < text.length) {
      const at = re.lastIndex, m = re.exec(text);
      if (m) { out.push(m[1]); continue; }
      const ch = text.slice(at).trim()[0];
      if (ch === '.') throw new Reject('不能写小数。长度要用 dist(两个点) 表示');
      throw new Reject(`不认识的符号“${ch}”`);
    }
    return out;
  }

  function parseStatement(tokens) {
    let i = 0;
    const peek = () => tokens[i];
    const show = (t) => (t === undefined ? '行尾' : `“${t}”`);
    const eat = (t) => {
      if (tokens[i] !== t) throw new Reject(`这里应该是“${t}”，实际是${show(tokens[i])}`);
      i++;
    };
    const name = (what) => {
      if (!isName(tokens[i])) throw new Reject(`这里应该写${what}，实际是${show(tokens[i])}`);
      return tokens[i++];
    };
    const end = () => { if (i < tokens.length) throw new Reject(`行尾多了${show(tokens[i])}，一行只写一步`); };
    const list = (item) => { const xs = [item()]; while (peek() === ',') { i++; xs.push(item()); } return xs; };
    const pair = (what) => { eat('('); const a = name(what); eat(','); const b = name(what); eat(')'); return [a, b]; };

    const first = tokens[0];
    if (first === 'def') {
      i++;
      const fn = name('函数名');
      eat('(');
      const params = list(() => name('参数'));
      eat(')'); eat('{'); end();
      return { t: 'def', name: fn, params, body: [] };
    }
    if ((first === 'mirror' || first === 'rotate') && tokens[1] === '(') {
      i++;
      eat('(');
      const args = [name(first === 'mirror' ? '对称轴' : '旋转中心')];
      if (first === 'rotate') { eat(','); args.push(name('点')); eat(','); args.push(name('点')); }
      eat(')'); eat('{'); end();
      return { t: 'block', kind: first, args, body: [] };
    }
    if (first === 'return') {
      i++;
      const names = list(() => name('要交出去的名字'));
      end();
      return { t: 'return', names };
    }
    if (first === 'stroke') {
      i++;
      const what = name('segment、arc 或圆的名字');
      if (what === 'segment' || what === 'arc') {
        eat('(');
        const on = name(what === 'arc' ? '圆' : '直线');
        eat(','); const a = name('端点');
        eat(','); const b = name('端点');
        eat(')'); end();
        return { t: 'stroke', shape: what, on, ends: [a, b] };
      }
      end();
      return { t: 'stroke', shape: 'circle', on: what, ends: [] };
    }
    if (first === 'assert') {
      i++;
      if (PREDICATES.includes(peek())) {
        const pred = tokens[i++];
        const args = pair('名字');
        end();
        return { t: 'assert', pred, args };
      }
      const term = () => {
        let n = 1n;
        if (isInt(peek())) {
          n = BigInt(tokens[i++]);
          if (peek() !== '*') return { n, pts: null };
          i++;
        }
        if (peek() !== 'dist') throw new Reject('断言要写成 dist(A, B) == dist(C, D)，或用 perp、parallel、tangent、on');
        i++;
        return { n, pts: pair('点') };
      };
      const left = term(); eat('=='); const right = term(); end();
      if (!left.pts && !right.pts) throw new Reject('断言里至少要有一个 dist');
      return { t: 'assert', pred: '==', left, right };
    }

    const names = list(() => {
      if (peek() === '_') return tokens[i++];
      return name('名字');
    });
    eat('=');
    if (!isName(peek()) || tokens[i + 1] !== '(') {
      throw new Reject('等号右边要写 line、circle、meet 或一个函数');
    }
    const fn = tokens[i++];
    eat('(');
    const args = list(() => {
      const t = peek();
      if (isInt(t)) { i++; return { int: Number(t) }; }
      const n = name('名字');
      if (peek() !== '(') return { name: n };
      if (n !== 'dist') throw new Reject('一行只做一步，括号里不能再套一步作图');
      return { dist: pair('点') };
    });
    eat(')'); end();
    return { t: 'let', names, fn, args };
  }

  function parse(source, src) {
    const items = [], problems = [];
    const open = []; // 还没写结尾的 def 和块，从外到里
    const title = (s) => (s.t === 'def' ? `def ${s.name}` : s.kind);
    source.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).forEach((raw, idx) => {
      const line = idx + 1;
      const text = raw.replace(/[（），＝｛｝＿＊／\u3000]/g, (c) => FULLWIDTH[c]).replace(/\/\/.*$/, '');
      if (!text.trim()) return;
      try {
        const tokens = tokenize(text);
        if (tokens[0] === '}') {
          if (tokens.length > 1) throw new Reject('“}”要单独占一行');
          if (!open.length) throw new Reject('多了一个“}”');
          open.pop();
          return;
        }
        const s = parseStatement(tokens);
        s.line = line;
        const at = open[open.length - 1];
        if (s.t === 'def') {
          if (at) open.push(s); // 照样认它的“}”，免得后面连带误报
          if (at) throw new Reject(`${at.t === 'def' ? 'def' : at.kind} 里面不能再写 def`);
          s.src = src;
        }
        (at ? at.body : items).push(s);
        if (s.t === 'def' || s.t === 'block') open.push(s);
      } catch (e) {
        if (!(e instanceof Reject)) throw e;
        problems.push({ line, message: e.message });
      }
    });
    for (const s of open) problems.push({ line: s.line, message: `${title(s)} 没有写结尾的“}”` });
    return { items, problems };
  }

  // ───────────────────────── 静态检查：名字、个数、大小写、先后 ─────────────────────────

  function validate(items, functions) {
    const problems = [];
    const guard = (s, f) => {
      try { f(); return true; } catch (e) {
        if (!(e instanceof Reject)) throw e;
        problems.push({ line: s.line, message: e.message });
        return false;
      }
    };
    const kind = (n) => (isPoint(n) ? '点' : '线或圆');

    function scope(known) {
      const failed = new Set(); // 作它的那一行已经报过错，不再连带报错
      const use = (n, want) => {
        if (!known.has(n) && !failed.has(n)) {
          throw new Reject(n === 'P' || n === 'Q'
            ? `函数里看不到外面的 ${n}，要用就当参数传进来` : `${n} 还没有作出来`);
        }
        if (want && isPoint(n) !== (want === '点')) throw new Reject(`这里要${want}，${n} 是${kind(n)}`);
      };
      const declare = (names) => {
        for (const n of names) {
          if (n === '_') continue;
          if (n === 'P' || n === 'Q') throw new Reject(`${n} 是自带的点，不能重新赋值`);
          if (RESERVED.has(n)) throw new Reject(`${n} 是语言里的词，不能当名字`);
          if (known.has(n)) throw new Reject(`${n} 已经用过了，换一个名字`);
          known.add(n);
        }
      };

      // 检查一次作图或调用，返回每个结果应该是什么
      function results(s) {
        const count = (n) => {
          if (s.args.length !== n) throw new Reject(`${s.fn} 要 ${n} 个参数，这里写了 ${s.args.length} 个`);
        };
        const arg = (a, want) => {
          if (a.int !== undefined) throw new Reject('作图时不能写数字。长度要用 dist(两个点) 表示');
          if (a.dist) throw new Reject('dist 在作图时只能当圆的半径');
          use(a.name, want);
        };
        const [x, y, z] = s.args;
        if (s.fn === 'line') { count(2); arg(x, '点'); arg(y, '点'); return ['线']; }
        if (s.fn === 'circle') {
          count(2); arg(x, '点');
          if (y.dist) y.dist.forEach((n) => use(n, '点')); else arg(y, '点');
          return ['圆'];
        }
        if (s.fn === 'meet') {
          count(2); arg(x, '线或圆'); arg(y, '线或圆');
          if (s.names.length > 2) throw new Reject('交点最多 2 个');
          return s.names.map(() => '点');
        }
        if (s.fn === 'divide') {
          count(3); arg(x, '点'); arg(y, '点');
          if (!(z.int >= 2 && z.int <= MAX_DIVIDE)) throw new Reject(`divide 的份数要写 2 到 ${MAX_DIVIDE} 的整数`);
          return Array(z.int - 1).fill('点');
        }
        if (s.fn === 'mirror' || s.fn === 'rotate') {
          throw new Reject(`${s.fn} 是块，要写成 ${s.fn === 'mirror' ? 'mirror(l)' : 'rotate(O, A, B)'} { … }，里面描边。只要一个点时用 reflect 或 rotate60`);
        }
        const f = functions.get(s.fn);
        if (!f) throw new Reject(`没有叫 ${s.fn} 的函数（函数要先定义再使用，也不能调用自己）`);
        count(f.params.length);
        s.args.forEach((a, i) => arg(a, kind(f.params[i])));
        s.target = f;
        return f.returns.map(kind);
      }

      function statement(s) {
        if (s.t === 'stroke') {
          use(s.on, '线或圆');
          s.ends.forEach((n) => use(n, '点'));
        } else if (s.t === 'assert' && s.pred === '==') {
          for (const t of [s.left, s.right]) if (t.pts) t.pts.forEach((n) => use(n, '点'));
        } else if (s.t === 'assert') {
          use(s.args[0], s.pred === 'on' ? '点' : '线或圆');
          use(s.args[1], '线或圆');
        } else if (s.t === 'block') {
          s.args.forEach((n) => use(n, s.kind === 'mirror' ? '线或圆' : '点'));
        } else {
          const want = results(s);
          if (s.names.length !== want.length) {
            throw new Reject(`${s.fn} 会给出 ${want.length} 个结果，这里写了 ${s.names.length} 个名字`);
          }
          if (s.names.every((n) => n === '_')) throw new Reject('至少要给一个结果起名字');
          s.names.forEach((n, i) => {
            if (n !== '_' && isPoint(n) !== (want[i] === '点')) {
              throw new Reject(`${n} 是${want[i]}，要用${want[i] === '点' ? '大' : '小'}写字母开头`);
            }
          });
          declare(s.names);
        }
      }
      const check1 = (s) => { if (!guard(s, () => statement(s))) (s.names || []).forEach((n) => failed.add(n)); };
      return { check1, use, declare };
    }

    const top = scope(new Set(['P', 'Q']));
    const own = new Set();
    function outside(s) { // 稿子里的一句。块不隔开名字，里面起的名字外面接着用
      if (s.t === 'return') problems.push({ line: s.line, message: 'return 只能写在 def 里' });
      else top.check1(s);
      if (s.t === 'block') s.body.forEach(outside);
    }
    for (const s of items) {
      if (s.t !== 'def') {
        outside(s);
      } else {
        const before = problems.length;
        guard(s, () => {
          if (RESERVED.has(s.name)) throw new Reject(`${s.name} 是语言里的词，不能当函数名`);
          if (isPoint(s.name)) throw new Reject('函数名要用小写字母开头');
          if (own.has(s.name)) throw new Reject(`函数 ${s.name} 已经定义过了`);
        });
        const inner = scope(new Set());
        guard(s, () => inner.declare(s.params));
        s.body.forEach((b, i) => {
          if (b.t === 'stroke') {
            problems.push({ line: b.line, message: 'def 里不能描边，把线和点 return 出去再描' });
          } else if (b.t === 'block') {
            problems.push({ line: b.line, message: `def 里不能写 ${b.kind} 块，写在稿子里` });
          } else if (b.t === 'return') {
            guard(b, () => {
              if (i !== s.body.length - 1) throw new Reject('return 要写在 def 的最后一行');
              b.names.forEach((x) => inner.use(x));
              s.returns = b.names;
            });
          } else inner.check1(b);
        });
        if (!s.body.length || s.body[s.body.length - 1].t !== 'return') {
          problems.push({ line: s.line, message: `函数 ${s.name} 最后要写 return` });
        }
        own.add(s.name);
        if (problems.length === before) functions.set(s.name, s);
      }
    }
    return problems;
  }

  // divide(A, B, n)：生成一段普通的 def 文本，再走同一套检查。
  // 从 A、B 朝相反方向各走等长的步子，交叉连线把 AB 分成 n 份。
  function divideSource(n) {
    const out = ['def divided(A, B) {', '  a = circle(A, B)', '  b = circle(B, A)', '  X1, Y1 = meet(a, b)',
      '  l = line(A, X1)', '  m = line(B, Y1)'];
    for (let i = 2; i < n; i++) {
      out.push(`  c${i} = circle(X${i - 1}, ${i === 2 ? 'A' : `X${i - 2}`})`, `  _, X${i} = meet(l, c${i})`,
        `  d${i} = circle(Y${i - 1}, ${i === 2 ? 'B' : `Y${i - 2}`})`, `  _, Y${i} = meet(m, d${i})`);
    }
    out.push('  s = line(A, B)');
    const T = [];
    for (let i = 1; i < n; i++) {
      out.push(`  e${i} = line(X${i}, Y${n - i})`, `  T${i} = meet(s, e${i})`);
      T.push(`T${i}`);
    }
    [...T, 'B'].forEach((t, i) => out.push(`  assert ${n} * dist(${i ? T[i - 1] : 'A'}, ${t}) == dist(A, B)`));
    out.push(`  return ${T.join(', ')}`, '}');
    return out.join('\n');
  }

  // ───────────────────────── 执行与验算 ─────────────────────────

  // 按顺序装入库文件。库是我们自己写的，有错就直接抛出，不当成稿子的错
  function loadLibrary(library, functions) {
    for (const { name, text } of library) {
      const { items, problems } = parse(text, name);
      for (const s of items) {
        if (s.t !== 'def') problems.push({ line: s.line, message: '库文件里只能写 def' });
        else if (functions.has(s.name)) problems.push({ line: s.line, message: `函数 ${s.name} 在前面的库文件里已经有了` });
      }
      problems.push(...validate(items, functions));
      if (problems.length) {
        throw new Error(`作图库有错：${problems.map((p) => `${name} 第 ${p.line} 行 ${p.message}`).join('；')}`);
      }
    }
  }

  function check(source, library = [], options = {}) {
    const limits = Object.assign({ work: 25000000, depth: 24, bits: 4096 }, options.limits);
    const result = { status: 'pass', complete: false, problems: [], steps: [], objects: [],
      names: { P: 0, Q: 1 }, strokes: [], stats: null };
    const functions = new Map();

    loadLibrary(library, functions);

    const draft = parse(source, '稿子');
    const early = [...draft.problems, ...validate(draft.items, functions)].sort((a, b) => a.line - b.line);
    if (early.length) {
      result.status = 'reject';
      // 同一行只留最先发现的一条
      result.problems = early.filter((p, i) => i === 0 || early[i - 1].line !== p.line)
        .map((p) => ({ verdict: 'reject', line: p.line, inner: null, message: p.message }));
      return result;
    }

    const F = createField(limits);
    const { add, sub, neg, mul, sq, div } = F;
    const zero = F.isZero;
    const dot = (u, v) => add(mul(u.x, v.x), mul(u.y, v.y));
    const cross = (u, v) => sub(mul(u.x, v.y), mul(u.y, v.x));
    const vec = (a, b) => ({ x: sub(b.x, a.x), y: sub(b.y, a.y) });
    const along = (a, t, d) => ({ x: add(a.x, mul(t, d.x)), y: add(a.y, mul(t, d.y)) });
    const dist2 = (a, b) => { const v = vec(a, b); return dot(v, v); };
    const samePoint = (a, b) => zero(sub(a.x, b.x)) && zero(sub(a.y, b.y));

    const onLine = (p, l) => zero(cross(l.d, vec(l.a, p)));
    const onCircle = (p, c) => zero(sub(dist2(c.o, p), c.r2));
    const onCurve = (p, x) => (x.type === 'line' ? onLine(p, x) : onCircle(p, x));
    const typeName = { line: '直线', circle: '圆' };

    const frames = [];
    const where = () => {
      const f = frames[frames.length - 1];
      return { line: frames[0].line, inner: frames.length > 1 ? { fn: f.fn, src: f.src, line: f.line } : null };
    };
    function object(type, data, from) {
      const o = Object.assign({ id: result.objects.length, type, from: from.map((x) => x.id) }, data);
      result.objects.push(o);
      return o;
    }
    function step(op, made, uses) {
      result.steps.push(Object.assign({ op, made: made.map((o) => o.id), uses: uses.map((o) => o.id) }, where()));
    }
    function problem(verdict, message) {
      result.problems.push(Object.assign({ verdict, message }, where()));
    }

    // 基本操作 1：过两个不同的点作直线
    function makeLine(A, B, name) {
      if (samePoint(A, B)) throw new Reject(`${A.name} 和 ${B.name} 是同一个点，定不出直线`);
      return object('line', { name, a: A, d: vec(A, B) }, [A, B]);
    }
    // 基本操作 2：以已知点为圆心，两个不同已知点的距离为半径作圆
    function makeCircle(O, A, B, name) {
      const r2 = dist2(A, B);
      if (zero(r2)) throw new Reject(`${A.name} 和 ${B.name} 是同一个点，半径为 0`);
      return object('circle', { name, o: O, r2 }, A === O ? [O, B] : [O, A, B]);
    }
    // 基本操作 3、4、5：交点，顺序见语言规范
    function intersections(x, y) {
      if (x.type === 'line' && y.type === 'line') {
        const c = cross(x.d, y.d);
        if (zero(c)) {
          throw new Reject(onLine(y.a, x) ? `${x.name} 和 ${y.name} 是同一条直线` : `${x.name} 和 ${y.name} 平行，没有交点`);
        }
        return [along(x.a, div(cross(vec(x.a, y.a), y.d), c), x.d)];
      }
      if (x.type === 'circle' && y.type === 'circle') {
        const D = vec(x.o, y.o), L = dot(D, D);
        if (zero(L)) {
          throw new Reject(zero(sub(x.r2, y.r2)) ? `${x.name} 和 ${y.name} 是同一个圆` : `${x.name} 和 ${y.name} 是同心圆，没有交点`);
        }
        const s = div(add(L, sub(x.r2, y.r2)), mul(F.rat(2n), L));
        const h = sub(div(x.r2, L), sq(s)), sg = F.sign(h), m = along(x.o, s, D);
        if (sg < 0) return [];
        if (sg === 0) return [m];
        const r = F.sqrt(h), left = { x: neg(D.y), y: D.x };
        return [along(m, r, left), along(m, neg(r), left)];
      }
      const l = x.type === 'line' ? x : y, c = x.type === 'line' ? y : x;
      const w = vec(c.o, l.a), L = dot(l.d, l.d), b = dot(l.d, w);
      const disc = sub(sq(b), mul(L, sub(dot(w, w), c.r2))), sg = F.sign(disc);
      if (sg < 0) return [];
      if (sg === 0) return [along(l.a, div(neg(b), L), l.d)];
      const r = F.sqrt(disc);
      return [along(l.a, div(sub(neg(b), r), L), l.d), along(l.a, div(add(neg(b), r), L), l.d)];
    }

    function holds(s, get) {
      if (s.pred === '==') {
        const side = (t) => mul(F.rat(t.n * t.n), t.pts ? dist2(get(t.pts[0]), get(t.pts[1])) : F.ONE);
        return zero(sub(side(s.left), side(s.right)));
      }
      const [x, y] = s.args.map(get);
      if (s.pred === 'on') return onCurve(x, y);
      if (s.pred === 'tangent') {
        if (x.type === 'line' && y.type === 'line') throw new Reject('两条直线之间没有相切');
        if (x.type === 'circle' && y.type === 'circle') {
          const L = dist2(x.o, y.o);
          return !zero(L) && zero(sub(sq(sub(sub(L, x.r2), y.r2)), mul(F.rat(4n), mul(x.r2, y.r2))));
        }
        const l = x.type === 'line' ? x : y, c = x.type === 'line' ? y : x;
        return zero(sub(sq(cross(l.d, vec(l.a, c.o))), mul(c.r2, dot(l.d, l.d))));
      }
      if (x.type !== 'line' || y.type !== 'line') throw new Reject(`${s.pred} 只能用在两条直线之间`);
      return s.pred === 'perp' ? zero(dot(x.d, y.d)) : zero(cross(x.d, y.d)) && !onLine(y.a, x);
    }

    const term = (t) => (t.pts ? `${t.n === 1n ? '' : `${t.n} * `}dist(${t.pts.join(', ')})` : String(t.n));
    const describe = (s) => (s.pred === '==' ? `${term(s.left)} == ${term(s.right)}` : `${s.pred}(${s.args.join(', ')})`);

    function stroke(s, get) {
      const c = get(s.on), ends = s.ends.map(get), want = s.shape === 'segment' ? 'line' : 'circle';
      if (c.type !== want) throw new Reject(`这里要用${typeName[want]}，${s.on} 是${typeName[c.type]}`);
      ends.forEach((p, i) => {
        if (onCurve(p, c)) return;
        const center = c.type === 'circle' && samePoint(p, c.o) ? `（${s.ends[i]} 是它的圆心）` : '';
        throw new Reject(`${s.ends[i]} 不在${typeName[want]} ${s.on} 上${center}`);
      });
      if (ends.length && samePoint(ends[0], ends[1])) throw new Reject(`${s.ends[0]} 和 ${s.ends[1]} 是同一个点`);
      result.strokes.push(Object.assign({ shape: s.shape, on: c.id, ends: ends.map((p) => p.id) }, where()));
      step('stroke', [], [c, ...ends]);
    }

    // ── 块：mirror 和 rotate ──
    // 块里的作图照常做一遍，然后把描出来的每一笔搬到别的位置。搬的办法仍然是基本操作：
    // 先用圆规作出圆心、端点的像，再作圆或直线，最后描边，每一步都进 steps，和手写的一样。
    // 已经有同一个点、直线或圆时直接用，不重复作。

    const cached = new WeakMap();
    const small = (o) => { // 小数坐标，只用来挑出值得精确比的对象
      if (!cached.has(o)) {
        const n = F.toNumber, c = o.type === 'line' ? o.a : o.type === 'circle' ? o.o : o;
        cached.set(o, [n(c.x), n(c.y), o.type === 'circle' ? n(o.r2) : 0]);
      }
      return cached.get(o);
    };
    const close = (a, b) => a.every((x, i) => Math.abs(x - b[i]) <= 1e-9 * Math.max(1, Math.abs(x)));
    const sameLine = (a, d, l) => zero(cross(d, l.d)) && onLine(a, l);
    const findPoint = (p) => {
      const at = small(p);
      return result.objects.find((o) => o.type === 'point' && close(small(o), at) && samePoint(o, p));
    };
    const findCircle = (o, r2) => {
      const at = small({ type: 'circle', o, r2 });
      return result.objects.find((c) => c.type === 'circle' && close(small(c), at) && samePoint(c.o, o) && zero(sub(c.r2, r2)));
    };
    const findLine = (a, d) => result.objects.find((l) => l.type === 'line' && sameLine(a, d, l));

    function circleAt(O, A, B, name) {
      const old = findCircle(O, dist2(A, B));
      if (old) return old;
      const c = makeCircle(O, A, B, name);
      step('circle', [c], A === O ? [O, B] : [O, A, B]);
      return c;
    }
    // 从几个圆里取两个圆心不同的，作出它们在位置 p 的交点。圆写成函数，轮到它才真的去作。
    // 位置 p 由对称或旋转算出，但它只有真的同时在两个圆上，才算作交点
    function crossing(p, circles, name) {
      let c = null, d = null;
      for (const f of circles) {
        const x = f();
        if (!c) c = x; else if (!samePoint(c.o, x.o)) { d = x; break; }
      }
      if (!d || !onCircle(p, c) || !onCircle(p, d)) throw new Undecided(`${name} 的位置没有对上`);
      const X = object('point', { name, x: p.x, y: p.y }, [c, d]);
      step('meet', [X], [c, d]);
      return X;
    }

    const memo = new Map(); // 同一条轴、同一个旋转写了好几块时，作过的像接着用
    function moves(s, get) {
      const key = [s.kind, ...s.args.map((n) => get(n).id)].join();
      if (!memo.has(key)) memo.set(key, s.kind === 'mirror' ? mirrorMove(s, get) : rotateMoves(s, get));
      return memo.get(key);
    }
    // image 算出 X 的像在哪里；circles 给出两个一定经过它的圆；known 是搬过来的圆里已经经过它的
    function mover(image, circles, flip, mark) {
      const done = new Map();
      const point = (X, known = []) => {
        if (!done.has(X)) {
          const p = image(X);
          done.set(X, samePoint(p, X) ? X : findPoint(p) || crossing(p, [...known.map((c) => () => c), ...circles(X)], X.name + mark));
        }
        return done.get(X);
      };
      return { flip, point, mark };
    }

    function mirrorMove(s, get) {
      const l = get(s.args[0]);
      if (l.type !== 'line') throw new Reject(`mirror 要沿直线对称，${s.args[0]} 是圆`);
      const [U, V] = l.from.map((i) => result.objects[i]), k = div(F.rat(2n), dot(l.d, l.d));
      const image = (X) => { const w = vec(l.a, X); return along(l.a, F.ONE, sub2(scale(mul(k, dot(w, l.d)), l.d), w)); };
      // 以轴上两个点为圆心，各作一个过 X 的圆，另一个交点就是 X 的像
      return [mover(image, (X) => [() => circleAt(U, U, X, 'c'), () => circleAt(V, V, X, 'd')], true, '′')];
    }
    const scale = (t, v) => ({ x: mul(t, v.x), y: mul(t, v.y) });
    const sub2 = (u, v) => ({ x: sub(u.x, v.x), y: sub(u.y, v.y) });

    function rotateMoves(s, get) {
      const [O, A, B] = s.args.map(get), [no, na, nb] = s.args;
      if (samePoint(A, B)) throw new Reject(`${na} 和 ${nb} 是同一个点，没有转动`);
      const u = vec(O, A), v = vec(O, B), r2 = dot(u, u);
      if (!zero(sub(r2, dot(v, v)))) throw new Reject(`${na} 和 ${nb} 到 ${no} 的距离不一样，绕 ${no} 转不过去`);
      // 转 k 次的方向 (cos, sin)。转过了一整圈还没回到起点，就是分不匀
      const one = { x: div(dot(u, v), r2), y: div(cross(u, v), r2) }, way = F.sign(one.y), turn = [{ x: F.ONE, y: F.ZERO }];
      for (let z = one; ; z = { x: sub(mul(z.x, one.x), mul(z.y, one.y)), y: add(mul(z.x, one.y), mul(z.y, one.x)) }) {
        const side = way * F.sign(z.y), last = turn.length > 1 ? way * F.sign(turn[turn.length - 1].y) : 1;
        if (side === 0 && F.sign(z.x) > 0) break;
        if (last < 0 && side > 0) throw new Reject(`从 ${na} 到 ${nb} 的角分不匀一圈，转不回 ${na}`);
        if (turn.length >= MAX_TURN) throw new Reject(`从 ${na} 到 ${nb} 的角太小，一圈超过 ${MAX_TURN} 份`);
        turn.push(z);
      }
      // 起点 A 每次转到的位置：圆规张成 AB，沿着圆一步步量过去
      const around = [A, B], n = turn.length;
      const place = (X, z) => { const w = vec(O, X); return { x: add(O.x, sub(mul(z.x, w.x), mul(z.y, w.y))), y: add(O.y, add(mul(z.y, w.x), mul(z.x, w.y))) }; };
      const corner = (k) => {
        if (!around[k]) {
          const p = place(A, turn[k]), C = corner(k - 1);
          around[k] = findPoint(p) || crossing(p, [() => circleAt(O, O, A, 'c'), () => circleAt(C, A, B, 'd')], `${A.name}′${k}`);
        }
        return around[k];
      };
      // X 离 O 多远、离 A 多远，它的像就离 O 多远、离转过去的 A 多远
      return turn.slice(1).map((z, i) => mover((X) => place(X, z),
        (X) => [() => circleAt(O, O, X, 'c'), () => (samePoint(X, A) ? circleAt(corner(i), A, B, 'd') : circleAt(corner(i + 1), A, X, 'd'))], false, n > 2 ? `′${i + 1}` : '′'));
    }

    // 把第 from 笔到第 till 笔照 move 搬一份。先搬母圆，端点多半就是它们的交点，不用另外作圆
    function copy(move, from, till, drawn) {
      const list = [], through = new Map();
      const at = (k) => { frames[frames.length - 1].line = k.inner ? k.inner.line : k.line; };
      for (let i = from; i < till; i++) {
        const k = result.strokes[i], on = result.objects[k.on], ends = k.ends.map((e) => result.objects[e]);
        const item = { i, k, on, ends, c: null };
        list.push(item);
        if (on.type === 'line') continue;
        at(k);
        const [Z, ...rest] = on.from.map((e) => result.objects[e]), [A, B] = rest.length === 2 ? rest : [Z, rest[0]];
        item.c = circleAt(move.point(Z), A, B, on.name + move.mark);
        for (const p of ends) through.set(p, [...(through.get(p) || []), item.c]);
      }
      for (const { i, k, on, ends, c: circle } of list) {
        at(k);
        const to = ends.map((p) => move.point(p, through.get(p)));
        let c = circle || findLine(to[0], vec(to[0], to[1]));
        if (!c) step('line', [c = makeLine(to[0], to[1], on.name + move.mark)], to);
        if (move.flip && circle) to.reverse(); // 镜子里的逆时针是顺时针
        const mark = trace(k.shape, c, to);
        if (drawn.has(mark)) continue; // 正好和已有的一笔重合，比如圆心在轴上的整圆
        drawn.add(mark);
        for (const p of to) if (!onCurve(p, c)) throw new Undecided(`${p.name} 的位置没有对上`);
        result.strokes.push(Object.assign({ shape: k.shape, on: c.id, ends: to.map((p) => p.id), of: i }, where()));
        step('stroke', [], [c, ...to]);
      }
    }
    // 一笔的记号：同样的图形、同样的两端就是同一笔。线段不分方向
    const trace = (shape, on, ends) => {
      const c = on.type === 'line' ? findLine(on.a, on.d) : findCircle(on.o, on.r2), e = ends.map((p) => findPoint(p).id);
      return [shape, c.id, ...(shape === 'segment' ? e.sort((a, b) => a - b) : e)].join();
    };

    function construct(s, get) {
      const [x, y] = s.args;
      if (s.fn === 'line') {
        const A = get(x.name), B = get(y.name), l = makeLine(A, B, s.names[0]);
        step('line', [l], [A, B]);
        return [l];
      }
      if (s.fn === 'circle') {
        const O = get(x.name), [A, B] = y.dist ? y.dist.map(get) : [O, get(y.name)];
        const c = makeCircle(O, A, B, s.names[0]);
        step('circle', [c], A === O ? [O, B] : [O, A, B]);
        return [c];
      }
      if (s.fn === 'meet') {
        const u = get(x.name), v = get(y.name), pts = intersections(u, v);
        if (!pts.length) throw new Reject(`${u.name} 和 ${v.name} 没有交点`);
        if (pts.length !== s.names.length) {
          throw new Reject(`${u.name} 和 ${v.name} 有 ${pts.length} 个交点，这里写了 ${s.names.length} 个名字`);
        }
        const made = pts.map((p, i) => (s.names[i] === '_' ? null : object('point', { name: s.names[i], x: p.x, y: p.y }, [u, v])));
        step('meet', made.filter(Boolean), [u, v]);
        return made;
      }
      let f = s.target;
      if (s.fn === 'divide') {
        const text = parse(divideSource(s.args[2].int), '展开稿'), fns = new Map();
        validate(text.items, fns);
        f = fns.get('divided');
      }
      const args = s.args.filter((a) => a.name).map((a) => get(a.name));
      return run(f.body, new Map(f.params.map((p, i) => [p, args[i]])), s.fn, f.src);
    }

    function run(items, env, fn, src) {
      const frame = { fn, src, line: 0 };
      frames.push(frame);
      const get = (n) => env.get(n);
      // 描边和断言不产生新对象，错了也能接着查后面的
      const soft = (f) => {
        try { f(); } catch (e) {
          if (e instanceof Reject) problem('reject', e.message);
          else if (e instanceof Undecided) problem('undecided', e.message);
          else throw e;
        }
      };
      const each = (items) => { for (const s of items) { const out = one(s); if (out) return out; } return null; };
      function one(s) {
        if (s.t === 'def') return null;
        frame.line = s.line;
        if (s.t === 'return') return s.names.map(get);
        if (s.t === 'block') {
          const from = result.strokes.length, wrong = result.problems.length;
          each(s.body);
          frame.line = s.line;
          const till = result.strokes.length, depth = frames.length;
          if (from === till && wrong === result.problems.length) problem('reject', `${s.kind} 块里没有描边，没有东西可以${s.kind === 'mirror' ? '对称' : '转'}`);
          soft(() => {
            const all = moves(s, get), drawn = new Set(result.strokes.slice(from).map((k) => trace(k.shape, result.objects[k.on], k.ends.map((e) => result.objects[e]))));
            frames.push({ fn: s.kind, src: '稿子', line: s.line });
            for (const m of all) copy(m, from, till, drawn);
          });
          frames.length = depth;
          return null;
        }
        if (s.t === 'let') {
          const before = result.objects.length, made = construct(s, get);
          s.names.forEach((n, i) => {
            if (n === '_') return;
            env.set(n, made[i]);
            if (frames.length > 1) return;
            result.names[n] = made[i].id; // 稿子里的名字 → 对象；函数内部的名字不在这张表里
            if (made[i].id >= before) made[i].name = n; // 函数原样交回来的旧对象不改名
          });
          return null;
        }
        soft(() => {
          if (s.t === 'stroke') { stroke(s, get); return; }
          const ok = holds(s, get);
          result.steps.push(Object.assign({ op: 'assert', ok, text: describe(s), made: [], uses: [] }, where()));
          if (!ok) problem('reject', `断言不成立：${describe(s)}`);
        });
        return null;
      }
      const out = each(items) || [];
      frames.pop();
      return out;
    }

    const P = object('point', { name: 'P', x: F.ZERO, y: F.ZERO }, []);
    const Q = object('point', { name: 'Q', x: F.ONE, y: F.ZERO }, []);
    try {
      run(draft.items, new Map([['P', P], ['Q', Q]]), null, '稿子');
      result.complete = true;
    } catch (e) { // 出错那一行之后的内容没有检查，complete 保持 false
      if (!(e instanceof Reject || e instanceof Undecided)) throw e;
      problem(e instanceof Reject ? 'reject' : 'undecided', e.message);
    }
    if (result.problems.some((p) => p.verdict === 'reject')) result.status = 'reject';
    else if (result.problems.length) result.status = 'undecided';

    // 验算到此为止。下面的坐标和条数只给界面看，不占验算的份额，也改不了结论
    const used = { roots: F.depth(), work: F.work() };

    // 画图用的小数坐标。每个数都已经在验算里算出来了，换成小数不用设上限
    F.refill(Infinity);
    const num = F.toNumber;
    const shown = result.objects.map((o) => {
      const base = { id: o.id, type: o.type, name: o.name, from: o.from };
      if (o.type === 'point') return Object.assign(base, { x: num(o.x), y: num(o.y) });
      if (o.type === 'line') return Object.assign(base, { x: num(o.a.x), y: num(o.a.y), dx: num(o.d.x), dy: num(o.d.y) });
      return Object.assign(base, { x: num(o.o.x), y: num(o.o.y), r: Math.sqrt(num(o.r2)) });
    });

    // 不同的直线、圆各有多少（同一条线作两次只算一条）。先比小数，差得明显的不用再精确比
    F.refill(limits.work);
    const far = (a, b) => Math.abs(a - b) > 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
    const apart = { // 参数是小数坐标
      line: (u, v) => {
        const n = Math.hypot(u.dx, u.dy), m = Math.hypot(v.dx, v.dy), x = v.x - u.x, y = v.y - u.y;
        return Math.abs(u.dx * v.dy - u.dy * v.dx) > 1e-9 * n * m || Math.abs(u.dx * y - u.dy * x) > 1e-9 * n * Math.max(1, Math.hypot(x, y));
      },
      circle: (u, v) => far(u.x, v.x) || far(u.y, v.y) || far(u.r, v.r),
    };
    const distinct = (type, same) => {
      const kept = [];
      for (const o of result.objects) {
        if (o.type === type && !kept.some((q) => !apart[type](shown[q.id], shown[o.id]) && same(q, o))) kept.push(o);
      }
      return kept.length;
    };
    try {
      result.stats = {
        lines: distinct('line', (u, v) => F.isZ(cross(u.d, v.d)) && F.isZ(cross(u.d, vec(u.a, v.a)))),
        circles: distinct('circle', (u, v) => F.isZ(sub(u.o.x, v.o.x)) && F.isZ(sub(u.o.y, v.o.y)) && F.isZ(sub(u.r2, v.r2))),
        strokes: result.strokes.length,
        steps: result.steps.filter((s) => s.op !== 'assert').length,
        roots: used.roots,
        work: used.work,
      };
    } catch (e) {
      if (!(e instanceof Undecided)) throw e; // 数不清就不报数，不影响验算结论
    }

    result.objects = shown;
    return result;
  }

  const VERDICT = { pass: '通过', reject: '拒绝', undecided: '无法判定' };
  function report(r) {
    const out = [VERDICT[r.status]];
    for (const p of r.problems) {
      const inner = p.inner ? `（在 ${p.inner.fn} 里，${p.inner.src} 第 ${p.inner.line} 行）` : '';
      out.push(`第 ${p.line} 行  ${VERDICT[p.verdict]}：${p.message}${inner}`);
    }
    if (r.stats && r.status === 'pass') {
      out.push(`直线 ${r.stats.lines}，圆 ${r.stats.circles}，描边 ${r.stats.strokes}，展开后 ${r.stats.steps} 步`);
    }
    return out.join('\n');
  }

  return { check, report, divideSource, createField, Reject, Undecided };
});
