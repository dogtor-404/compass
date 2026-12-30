/* 排行榜上的分数。B站 的榜只认一个整数，从高到低排，另外能附一句不超过 200 字的说明。
 *
 * 先比解锁了几张，一样多再比总步数，少的在前，所以分数 = 张数 × UNIT − 总步数。
 * 说明里写每张图用了几步，比如“benz38 chanel120”，点开一个人就看得到。
 * 图越加越多会装不下，打包时会查，见 build.cjs。 */
export const UNIT = 500_000;                       // 比谁的总步数都大。B站 的分数最多到 16777215，够排 33 张图
export const TOP = 16_777_215, LONG = 200;         // B站 的上限：分数、说明的长度

export function pack(best) { // best：图的编号 → 用了几步
  const list = Object.entries(best), steps = list.reduce((sum, [, n]) => sum + n, 0);
  return { score: list.length * UNIT - Math.min(steps, UNIT - 1), scoreNote: list.map(([id, n]) => id + n).join(' ') };
}
export function unpack({ score, scoreNote }) { // 说明是别人的浏览器交上来的，只认得出的才要
  const count = Math.max(0, Math.ceil(score / UNIT)), best = {};
  for (const [, id, n] of (scoreNote || '').matchAll(/(?:^| )([a-z]+)([1-9]\d{0,5})(?= |$)/g)) best[id] = +n;
  return { count, steps: count * UNIT - score, best };
}
