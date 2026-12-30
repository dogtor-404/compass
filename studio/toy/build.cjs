/* 打包成 B站 Toy：node studio/toy/build.cjs → studio/toy/dist/compass-toy.zip，到 https://www.bilibili.com/toy/publish/ 上传。
 * 同一份解开了放在 dist/compass-toy/，要先在电脑上看，在那里起一个服务器，比如 python3 -m http.server。
 * 页面就是网页版那一份（../src/index.html），只换掉下面 SWAPS 里的几处。
 * 不想带哪一组示例：--without logo,gaigong */
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { read, LIB, SKILL, GUIDE, PAGES, examples, inScript, inJson, bundle, fill } = require('../pack.cjs');
const esbuild = require('esbuild');

const NAME = 'compass-toy', DIST = path.join(__dirname, 'dist'), OUT = path.join(DIST, NAME);
const TARGET = ['chrome88', 'safari15.4'];         // App 里的网页跟着手机系统走，有的很旧
const GROUP = { logo: 'Logo', gaigong: '盖工《古法画图》' };
const without = (process.argv[process.argv.indexOf('--without') + 1 || process.argv.length] ?? '').split(',').filter(Boolean);
for (const x of without) if (!GROUP[x]) throw new Error(`没有 ${x} 这一组，能不带的有 ${Object.keys(GROUP).join('、')}`);

/* ── 页面 ── 左边是网页版里的写法，右边换成什么。每条都正好有一处，不然就是网页版改过了，这里也要跟着看一眼 */
const SDK = '<script id="sdk" async src="//s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js" onload="this.done=1" onerror="this.done=1"></script>';
const LOGO = !without.includes('logo');             // 灰色的图案都在这一组，排行榜比的就是它们
const CUP = '    <button id="cup" class="ico" aria-label="排行榜" aria-haspopup="dialog" title="排行榜"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M5 2.500H13V7.500A4 4 0 0 1 5 7.500ZM5 4H2.500V5A3 3 0 0 0 5.200 8M13 4H15.500V5A3 3 0 0 1 12.800 8M9 11.500V15M5.500 15.500H12.500"/></svg><span>排行榜</span></button>\n';
const RANK = `<dialog id="rank" closedby="any" aria-labelledby="rankt">
  <button class="x" data-close aria-label="关闭">×</button>
  <h1 id="rankt">排行榜</h1>
  <p class="how">先比解锁了几张灰色的图案，一样多再比总步数，少的在前。直线、圆、取交点、描边各算一步；对称、旋转、函数拆开来算。</p>
  <div id="me"></div>
  <p id="rankwhy" role="status"></p>
  <ol id="ranks" role="list"></ol>
</dialog>

`;
const SWAPS = [
  [/<meta name="claude:search"[^>]*>/, '<meta name="description" content="用直尺和圆规一步步画出图案。看别人的作法怎么走，也可以自己画：在图上点，或者写作图稿。">'],
  ['<style>', `${SDK}\n<style>`],
  ['<div class="app" id="app" data-page="studio">', '<div class="app" id="app" data-page="studio" data-view="paper">'],
  // 放自己的图：只要能传图，B站 就会盖上访问者水印，所以不放
  [/ *<button id="pick"[^]*?<\/button>\n/, LOGO ? CUP : ''], // 空出来的地方放排行榜，见 rank.js
  ...(LOGO ? [['<dialog id="out"', `${RANK}<dialog id="out"`], ['通过了就会变成彩色。', '通过了就会变成彩色，还能放上排行榜。']] : []),
  [/ *<input id="file"[^>]*>\n/, ''],
  ['点“新建”，选同一张图，再把作图稿贴进去。', '打开空白稿，把作图稿贴进去。'],
  ['<button class="new">新建，放上同一张图</button>', '<button class="blank">打开空白稿，贴进去</button>'],
  [/ *<li><strong>想加自己的图案<\/strong>[^]*?<\/li>\n/, ''],
  // 只能跳到 B站 里面，还得经过它的接口，见 links.js
  [/<a href="https:\/\/space\.bilibili\.com\/(\d+)" [^>]*>(.*?)<\/a>/, '<button class="link" data-space="$1">$2</button>'],
  [/<a href="https:\/\/space\.bilibili\.com\/\d+\/lists[^>]*>(.*?)<\/a>/, '$1'],
  [/<a href="https:\/\/www\.bilibili\.com\/video\/(BV\w+)\/\?t=(\d+)" [^>]*>(.*?)<\/a>/, '<button class="link" data-video="$1" data-from="$2">$3</button>'],
  [/ *<p>[^\n]*github\.com[^\n]*<\/p>\n/, ''],
  ['<a class="btn" id="svg">存 SVG</a>', ''],      // 手机相册存不了 SVG
  [' autofocus>', '>'],                            // 嵌在别的网页里，这个会报一句错
  ...(!LOGO ? [[/ *<li><strong>想练手<\/strong>[^]*?<\/li>\n/, '']] : []),
  ...(without.includes('gaigong') ? [[/(<main class="read" id="about" hidden>\n) *<section class="lead">[^]*?<\/section>\n/, '$1'], [/ *<p>你也可以用[^\n]*盖工[^\n]*<\/p>\n/, '']] : []),
];
let page = read('studio/src/index.html');
for (const [from, to] of SWAPS) {
  const n = typeof from === 'string' ? page.split(from).length - 1 : [...page.matchAll(new RegExp(from, 'g'))].length;
  if (n !== 1) throw new Error(`网页版里该换掉的这一处有 ${n} 个：${from}`);
  page = page.replace(from, to);
}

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
  '/*@checker*/': inScript(old(read('kanon/checker.js'))),
  '/*@score*/': inScript(old(read('studio/score.js'))),
  '/*@data*/': inJson({ LIB, EXAMPLES, SKILL, GUIDE }),
  '/*@app*/': inScript(bundle('toy/main.js', { target: TARGET })),
  ...PAGES,
});

/* ── 上传前先查一遍 ── 平台不收的、审核会拦的 */
const HOSTS = ['s1.hdslb.com', 'www.bilibili.com', 'www.w3.org']; // 接口、稿子里写的原视频、SVG 的命名空间
const stop = (why) => { throw new Error(`不能上传：${why}`); };
const used = EXAMPLES.filter((d) => d.ref).map((d) => path.basename(d.ref.url)), original = (file) => path.join(__dirname, '../originals', file);
if (Buffer.byteLength(html) > 1024 * 1024) stop('index.html 超过 1 MB');
for (const x of ['type="file"', 'FileReader', '_blank', 'window.open', 'contenteditable', 'light-dark(']) if (html.includes(x)) stop(`网页里有 ${x}`);
if (html.includes('<textarea') && !html.includes('.checkInputSafety(')) stop('能打字，却没有接文字检测');
for (const [name, text] of [['网页', html], ...used.filter((f) => f.endsWith('.svg')).map((f) => [f, fs.readFileSync(original(f), 'utf8')])]) {
  for (const [, host] of text.matchAll(/(?:https?:)?\/\/([\w-]+(?:\.[\w-]+)+)/g)) if (!HOSTS.includes(host)) stop(`${name}里有站外的网址 ${host}`);
}

const goals = EXAMPLES.filter((d) => d.bare);      // 排行榜的分数和说明装不装得下，见 tally.js。每张图的步数按五位数留
if (goals.some((d) => !/^[a-z]+$/.test(d.id))) stop('排行榜的说明里，图的编号只能是小写字母');
if (goals.reduce((n, d) => n + d.id.length + 6, -1) > 200 || goals.length * 500_000 > 16_777_215) stop('灰色的图案太多，排行榜的说明装不下');

/* ── 写出来 ── */
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'pics'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), html);
for (const file of used) fs.copyFileSync(original(file), path.join(OUT, 'pics', file));
execFileSync('zip', ['-qrX', `../${NAME}.zip`, '.'], { cwd: OUT });
const kb = (f) => `${(fs.statSync(f).size / 1024).toFixed(0)} KB`;
console.log(`studio/toy/dist/${NAME}.zip ${kb(path.join(DIST, `${NAME}.zip`))}：index.html ${kb(path.join(OUT, 'index.html'))}，原图 ${used.length} 张，示例 ${EXAMPLES.length} 份`);
