/* 旧手机上的浏览器缺的几个方法，要最先加载。新的语法由打包时换掉，见 build.cjs。 */
const add = (name, value) => { if (!(name in Array.prototype)) Object.defineProperty(Array.prototype, name, { value, writable: true, configurable: true }); };
add('at', function (i) { return this[i < 0 ? this.length + i : i]; });
add('findLastIndex', function (test) {
  let i = this.length - 1;
  while (i >= 0 && !test(this[i], i, this)) i--;
  return i;
});
add('findLast', function (test) { return this[this.findLastIndex(test)]; });
