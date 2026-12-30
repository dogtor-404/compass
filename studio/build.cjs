/* 把检查器、作图库、示例、Skill、Kanon 写法和界面装进一个网页：node studio/build.cjs → studio/index.html
 * 装成一个文件，双击就能开，发到手机上也能用，不需要服务器。
 * 界面的源码在 src/，从 src/main.js 开始看；示例的清单在 pack.cjs。第一次用先在 studio 里 npm install。 */
'use strict';
const fs = require('fs'), path = require('path');
const { read, LIB, SKILL, GUIDE, PAGES, examples, inScript, inJson, bundle, fill } = require('./pack.cjs');

const MIME = { '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png' };
const inline = (file) => `data:${MIME[path.extname(file)]};base64,${fs.readFileSync(path.join(__dirname, 'originals', file)).toString('base64')}`;

const html = fill(read('studio/src/index.html'), {
  '/*@style*/': read('studio/src/style.css') + read('studio/src/hand/hand.css'),
  '/*@checker*/': inScript(read('kanon/checker.js')),
  '/*@score*/': inScript(read('studio/score.js')),
  '/*@data*/': inJson({ LIB, EXAMPLES: examples(inline), SKILL, GUIDE }),
  '/*@app*/': inScript(bundle('src/main.js')),
  ...PAGES,
});
fs.writeFileSync(path.join(__dirname, 'index.html'), html);
console.log(`studio/index.html ${(html.length / 1024).toFixed(0)} KB`);
