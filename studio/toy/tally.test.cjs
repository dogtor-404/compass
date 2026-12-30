/* 排行榜分数的测试：node studio/toy/tally.test.cjs */
'use strict';
const assert = require('assert'), path = require('path');
const m = { exports: {} };
new Function('module', 'exports', require('esbuild').buildSync({ entryPoints: [path.join(__dirname, 'tally.js')], bundle: true, format: 'cjs', write: false }).outputFiles[0].text)(m, m.exports);
const { pack, unpack, UNIT, TOP, LONG } = m.exports;
let bad = 0;
const test = (name, fn) => { try { fn(); console.log(`通过  ${name}`); } catch (e) { bad++; console.log(`没通过  ${name}\n      ${e.message}`); } };
const score = (best) => pack(best).score;

test('多解锁一张，总步数再多也排在前面', () => assert(score({ benz: 9000, chanel: 9000 }) > score({ benz: 8 })));
test('一样多的，总步数少的在前', () => assert(score({ benz: 30, chanel: 50 }) > score({ benz: 40, chanel: 41 })));
test('每次进步，分数都变高，B站 才会记下来', () => {
  let last = -Infinity;
  for (const best of [{ benz: 60 }, { benz: 41 }, { benz: 41, vw: 700 }, { benz: 41, vw: 699 }, { benz: 41, vw: 699, cbs: 12 }]) { assert(score(best) > last); last = score(best); }
});
test('交上去的，拿回来一样', () => {
  const best = { benz: 38, instagram: 120, vw: 1632 };
  assert.deepStrictEqual(unpack(pack(best)), { count: 3, steps: 1790, best });
  assert.deepStrictEqual(unpack(pack({})), { count: 0, steps: 0, best: {} });
});
test('总步数大得离谱，也不会少算一张', () => assert.strictEqual(unpack(pack({ benz: UNIT * 3, vw: 1 })).count, 2));
test('别人乱写的说明，认不出的不要', () => {
  const read = (scoreNote) => unpack({ score: 1, scoreNote }).best;
  assert.deepStrictEqual(read('<img src=x> benz38 vw-3 cbs0 shell12x gucci9999999'), { benz: 38 });
  assert.deepStrictEqual(read(undefined), {});
});
test('全部解锁，分数和说明都在 B站 的上限以内', () => {
  const ids = Object.keys(require('../originals/index.json')), all = pack(Object.fromEntries(['benz', 'chanel', 'airbnb', 'honda', 'xiaomi', 'cbs', 'tesla', 'shell', 'youtube', 'vw', 'instagram', 'tiktok', 'gucci'].map((id) => { assert(ids.includes(id), id); return [id, 99999]; })));
  assert(all.score <= TOP && all.scoreNote.length <= LONG);
});
console.log(bad ? `\n${bad} 项没通过` : '\n全部通过');
process.exitCode = bad ? 1 : 0;
