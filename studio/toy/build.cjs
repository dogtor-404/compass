/* 打包成 B站 Toy：node studio/toy/build.cjs → studio/toy/dist/compass-toy.zip，到 https://www.bilibili.com/toy/publish/ 上传。
 * 同一份解开了放在 dist/compass-toy/，要先在电脑上看，在那里起一个服务器，比如 python3 -m http.server。
 * 不想带哪一组示例：--without logo,gaigong */
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { read, LIB, examples, inScript, inJson, bundle, fill } = require('../pack.cjs');
const esbuild = require('esbuild');

const NAME = 'compass-toy', DIST = path.join(__dirname, 'dist'), OUT = path.join(DIST, NAME);
const TARGET = ['chrome88', 'safari15.4'];         // App 里的网页跟着手机系统走，有的很旧
const GROUP = { logo: 'Logo', gaigong: '盖工《古法画图》' };
const without = (process.argv[process.argv.indexOf('--without') + 1 || process.argv.length] ?? '').split(',').filter(Boolean);
for (const x of without) if (!GROUP[x]) throw new Error(`没有 ${x} 这一组，能不带的有 ${Object.keys(GROUP).join('、')}`);

/* ── 页面 ── 教程、画面、选图、导出这几块和网页版是同一份 */
const studio = read('studio/src/index.html');
function cut(tag, id) {
  const got = studio.match(new RegExp(`^ *<${tag} [^>]*id="${id}"[^]*?</${tag}>`, 'm'));
  if (!got) throw new Error(`src/index.html 里没找到 #${id}`);
  return got[0];
}
function drop(html, ...parts) { // 去掉用不着的几处，找不到就是 src 里改过了
  for (const x of parts) { if (html.split(x).length !== 2) throw new Error(`该去掉的 ${x} 不是正好一处`); html = html.replace(x, ''); }
  return html;
}
let page = read('studio/toy/index.html');
for (const x of Object.keys(GROUP)) page = page.replace(new RegExp(`<!--${x}-->([^]*?)<!--/${x}-->`, 'g'), without.includes(x) ? '' : '$1');

function light(css) { // Toy 只有浅色，light-dark(浅, 深) 只留前一个，旧浏览器也不认识这个写法
  for (let i; (i = css.indexOf('light-dark(')) >= 0;) {
    let depth = 0, comma = 0, j = i + 10;
    for (; ; j++) {
      if (css[j] === '(') depth++; else if (css[j] === ')' && !--depth) break; else if (css[j] === ',' && depth === 1) comma ||= j;
    }
    css = css.slice(0, i) + css.slice(i + 11, comma) + css.slice(j + 1);
  }
  return css.replace('color-scheme:light dark', 'color-scheme:light');
}
const old = (code) => esbuild.transformSync(code, { target: TARGET, charset: 'utf8' }).code;

const pics = new Set();
const EXAMPLES = examples((file) => { pics.add(file); return `./pics/${file}`; }).filter((d) => !without.some((x) => GROUP[x] === d.group));
const html = fill(page, {
  '/*@style*/': light(read('studio/src/style.css') + read('studio/src/hand/hand.css')) + read('studio/toy/toy.css'),
  '<!--@lesson-->': cut('section', 'lesson'),
  '<!--@paper-->': cut('section', 'paper'),
  '<!--@shelf-->': cut('dialog', 'shelf'),
  '<!--@out-->': drop(cut('dialog', 'out'), '<a class="btn" id="svg">存 SVG</a>', ' autofocus'), // 相册存不了 SVG；嵌在别的网页里，autofocus 会报一句错
  '/*@checker*/': inScript(old(read('kanon/checker.js'))),
  '/*@score*/': inScript(old(read('studio/score.js'))),
  '/*@data*/': inJson({ LIB, EXAMPLES }),
  '/*@app*/': inScript(bundle('toy/main.js', { target: TARGET })),
});

/* ── 上传前先查一遍 ── 平台不收的、审核会拦的 */
const HOSTS = ['s1.hdslb.com', 'www.bilibili.com', 'www.w3.org']; // 接口、稿子里写的原视频、SVG 的命名空间
const stop = (why) => { throw new Error(`不能上传：${why}`); };
const used = EXAMPLES.filter((d) => d.ref).map((d) => path.basename(d.ref.url)), original = (file) => path.join(__dirname, '../originals', file);
if (Buffer.byteLength(html) > 1024 * 1024) stop('index.html 超过 1 MB');
for (const x of ['<textarea', 'type="file"', 'FileReader', '_blank', 'window.open', 'contenteditable', 'light-dark(']) if (html.includes(x)) stop(`网页里有 ${x}`);
for (const [name, text] of [['网页', html], ...used.filter((f) => f.endsWith('.svg')).map((f) => [f, fs.readFileSync(original(f), 'utf8')])]) {
  for (const [, host] of text.matchAll(/(?:https?:)?\/\/([\w-]+(?:\.[\w-]+)+)/g)) if (!HOSTS.includes(host)) stop(`${name}里有站外的网址 ${host}`);
}

/* ── 写出来 ── */
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'pics'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), html);
for (const file of used) fs.copyFileSync(original(file), path.join(OUT, 'pics', file));
execFileSync('zip', ['-qrX', `../${NAME}.zip`, '.'], { cwd: OUT });
const kb = (f) => `${(fs.statSync(f).size / 1024).toFixed(0)} KB`;
console.log(`studio/toy/dist/${NAME}.zip ${kb(path.join(DIST, `${NAME}.zip`))}：index.html ${kb(path.join(OUT, 'index.html'))}，原图 ${used.length} 张，示例 ${EXAMPLES.length} 份`);
