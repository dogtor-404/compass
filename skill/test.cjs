/* 核对 SKILL.md 和 Kanon 写法（kanon/guide.md）：每段 kn 代码都要通过检查，注释里写的坐标要和算出来的一致。
 * 用法：node skill/test.cjs */
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const Kanon = require('../kanon/checker.js');
const LIB = JSON.parse(read('kanon/lib/index.json')).map((name) => ({ name, text: read(`kanon/lib/${name}`) }));

let bad = 0, points = 0;
const blocks = ['skill/SKILL.md', 'kanon/guide.md'].flatMap((f) => [...read(f).matchAll(/^```kn\n([\s\S]*?)^```$/gm)]
  .map((m, i) => ({ text: m[1], title: `${f} 第 ${i + 1} 段` })));
blocks.forEach(({ text, title }) => {
  const r = Kanon.check(text, LIB);
  if (r.status !== 'pass') { bad++; console.log(`${title}没有通过\n${Kanon.report(r)}`); return; }
  for (const [, name, x, y] of text.matchAll(/([A-Z]\w*)\((-?[\d.]+), (-?[\d.]+)\)/g)) {
    const p = r.objects[r.names[name]];
    points++;
    if (!p || Math.hypot(p.x - x, p.y - y) > 0.001) { bad++; console.log(`${title}：${name} 写的是 (${x}, ${y})，算出来是 ${p ? `(${p.x.toFixed(3)}, ${p.y.toFixed(3)})` : '没有这个点'}`); }
  }
});
console.log(bad ? `有 ${bad} 处不对` : `全部通过：${blocks.length} 段稿子，${points} 个坐标`);
process.exitCode = bad ? 1 : 0;
