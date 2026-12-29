/* 把检查器、作图库、示例、Skill、Kanon 写法和界面装进一个网页：node studio/build.cjs → studio/index.html
 * 装成一个文件，双击就能开，发到手机上也能用，不需要服务器。
 * 界面的源码在 src/，从 src/main.js 开始看。第一次用先在 studio 里 npm install。 */
'use strict';
const fs = require('fs'), path = require('path');
const esbuild = require('esbuild'), thumbnail = require('./thumbnail.cjs'), markdown = require('./markdown.cjs');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const inScript = (text) => text.replace(/<\/script/g, '<\\/script');

// 示例按组放，组里的次序就是页面上的次序
const GROUPS = [
  ['入门', '', ['flower', 'vesica', 'bisector', 'trisect']],
  ['盖工《古法画图》', 'gaigong/', ['three-centre-arch', 'cordoba-arch', 'umbrella', 'biohazard', 'nautilus', 'gothic-window', 'sharingan', 'mangekyo', 'eternal', 'batman']],
  ['Logo', 'logo/', ['openai', 'google', 'apple', 'chrome', 'bluetooth', 'mcdonalds', 'nike']],
];
// 只放原图、不给作法的，接在 Logo 一组后面。奔驰、香奈儿比较简单，留给用户当作业，稿子在 kanon/examples/logo；
// 其余的还没推，推出来以后挪到上面去
const BARE = {
  benz: '奔驰', chanel: '香奈儿',
  airbnb: 'Airbnb', honda: '本田', xiaomi: '小米', cbs: 'CBS', tesla: '特斯拉', shell: '壳牌',
  youtube: 'YouTube', vw: '大众', instagram: 'Instagram', tiktok: 'TikTok', gucci: 'Gucci',
};
const LIB = JSON.parse(read('kanon/lib/index.json')).map((name) => ({ name, text: read(`kanon/lib/${name}`) }));
// 每份示例照着画的那张原稿，出处写在 originals/index.json 里
const ORIGINALS = JSON.parse(read('studio/originals/index.json'));
const MIME = { '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png' };
function original(id) {
  if (!ORIGINALS[id]) return undefined;
  const { file, from, ...rest } = ORIGINALS[id], data = fs.readFileSync(path.join(__dirname, 'originals', file));
  return { url: `data:${MIME[path.extname(file)]};base64,${data.toString('base64')}`, ...rest };
}
const EXAMPLES = GROUPS.flatMap(([group, dir, ids]) => ids.map((id) => {
  const text = read(`kanon/examples/${dir}${id}.kn`), ref = original(id);
  return { id, group, title: text.match(/^\/\/ (.*?)(?:：|，|$)/m)[1], pic: ref ? undefined : thumbnail(id, text, LIB), ref, text };
}));
for (const [id, name] of Object.entries(BARE)) {
  const title = `${name}${/\w$/.test(name) ? ' ' : ''}标志`;
  EXAMPLES.push({ id, group: 'Logo', bare: true, title, ref: original(id), text: `// ${title}：还没有作法\n// 从 P、Q 两个点开始\n` });
}

const SKILL = read('skill/SKILL.md').replace(/^---\n[\s\S]*?\n---\n+/, ''); // 开头那段是给 Skill 目录看的，聊天窗口用不上
const GUIDE = read('kanon/guide.md');
const [guideIntro, guideBody] = markdown(GUIDE).split(/\n(?=<h3>)([\s\S]*)/); // 开头的标题和一句话放在按钮上面

const app = esbuild.buildSync({
  absWorkingDir: __dirname, entryPoints: ['src/main.js'], bundle: true, format: 'iife', charset: 'utf8', write: false,
}).outputFiles[0].text;

const parts = {
  '/*@style*/': read('studio/src/style.css') + read('studio/src/hand/hand.css'),
  '/*@checker*/': inScript(read('kanon/checker.js')),
  '/*@score*/': inScript(read('studio/score.js')),
  '/*@data*/': JSON.stringify({ LIB, EXAMPLES, SKILL, GUIDE }).replace(/</g, '\\u003c'),
  '/*@app*/': inScript(app),
  '<!--@skill-->': markdown(SKILL),
  '<!--@guide-intro-->': guideIntro,
  '<!--@guide-->': guideBody,
};
let html = read('studio/src/index.html');
for (const [mark, text] of Object.entries(parts)) {
  if (html.split(mark).length !== 2) throw new Error(`src/index.html 里应该正好有一处 ${mark}`);
  html = html.replace(mark, () => text);
}
fs.writeFileSync(path.join(__dirname, 'index.html'), html);
console.log(`studio/index.html ${(html.length / 1024).toFixed(0)} KB`);
