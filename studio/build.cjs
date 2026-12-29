/* 把检查器、作图库和示例装进一个网页：node studio/build.cjs → studio/index.html
 * 装成一个文件，双击就能开，发到手机上也能用，不需要服务器。 */
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const json = (x) => JSON.stringify(x).replace(/</g, '\\u003c');

const lib = JSON.parse(read('kanon/lib/index.json')).map((name) => ({ name, text: read(`kanon/lib/${name}`) }));
// 示例按组放，组里的次序就是页面上的次序
const Kanon = require('../kanon/checker.js'), outline = require('./outline.js');
const groups = [
  ['入门', '', ['flower', 'vesica', 'bisector', 'trisect']],
  ['盖工《古法画图》', 'gaigong/', ['three-centre-arch', 'cordoba-arch', 'umbrella', 'biohazard', 'nautilus', 'gothic-window', 'sharingan', 'mangekyo', 'eternal', 'batman', 'batman-ellipse']],
  ['自己推的图', '', ['openai']],
];

// 示例的小图：有描边的画成图，没有描边的画作图线
function picture(id, text) {
  const r = Kanon.check(text, lib);
  if (r.status !== 'pass') console.warn(`注意：示例 ${id} 没有通过检查`);
  let q = outline(r), thin = 0.022;
  if (!q.box) {
    const own = [...new Set(Object.values(r.names))].map((i) => r.objects[i]), f = (v) => +v.toFixed(4), cs = own.filter((o) => o.type === 'circle'), box = [Math.min(...cs.map((c) => c.x - c.r)), Math.min(...cs.map((c) => -c.y - c.r)), Math.max(...cs.map((c) => c.x + c.r)), Math.max(...cs.map((c) => -c.y + c.r))];
    const ring = (c) => `M${f(c.x - c.r)} ${f(-c.y)}a${f(c.r)} ${f(c.r)} 0 1 0 ${f(2 * c.r)} 0a${f(c.r)} ${f(c.r)} 0 1 0 ${f(-2 * c.r)} 0Z`;
    const span = (l) => { const [A, B] = l.from.map((i) => r.objects[i]), e = 0.25; return `M${f(A.x - e * (B.x - A.x))} ${f(-A.y + e * (B.y - A.y))}L${f(B.x + e * (B.x - A.x))} ${f(-B.y - e * (B.y - A.y))}`; };
    q = { fill: '', open: cs.map(ring).join('') + own.filter((o) => o.type === 'line').map(span).join(''), box: [box[0], box[1], box[2] - box[0], box[3] - box[1]] }; thin = 0.014;
  }
  const [x, y, w, h] = q.box, m = Math.max(w, h * 1.25), pad = m * 0.04;
  return `<svg viewBox="${[x - pad, y - pad, w + 2 * pad, h + 2 * pad].map((v) => +v.toFixed(4)).join(' ')}" aria-hidden="true">${outline.svg(q, `pic-${id}`, m * thin)}</svg>`;
}
const examples = groups.flatMap(([group, dir, ids]) => ids.map((id) => {
  const text = read(`kanon/examples/${dir}${id}.kn`);
  return { id, group, title: text.match(/^\/\/ (.*?)(?:：|，|$)/m)[1], pic: picture(id, text), text };
}));
const parts = {
  '/*@checker*/': read('kanon/checker.js').replace(/<\/script/g, '<\\/script'),
  '/*@outline*/': read('studio/outline.js'),
  '/*@score*/': read('studio/score.js'),
  '/*@data*/': `const LIB = ${json(lib)};\nconst EXAMPLES = ${json(examples)};`,
};
let html = read('studio/studio.html');
for (const [mark, text] of Object.entries(parts)) {
  if (html.split(mark).length !== 2) throw new Error(`studio.html 里应该正好有一处 ${mark}`);
  html = html.replace(mark, () => text);
}
fs.writeFileSync(path.join(__dirname, 'index.html'), html);
console.log(`studio/index.html ${(html.length / 1024).toFixed(0)} KB`);
