/* 两个打包脚本共用的：装进网页的内容，和把网页拼起来的几个小工具。
 * 网页版见 build.cjs，B站 Toy 版见 toy/build.cjs。第一次用先在 studio 里 npm install。 */
'use strict';
const fs = require('fs'), path = require('path');
const esbuild = require('esbuild'), thumbnail = require('./thumbnail.cjs'), markdown = require('./markdown.cjs');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

/* ── 示例 ── 按组放，组里的次序就是页面上的次序 */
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

function examples(urlOf) { // 全部示例。urlOf：原稿的文件名换成网页里用的网址
  const original = (id) => {
    if (!ORIGINALS[id]) return undefined;
    const { file, from, ...rest } = ORIGINALS[id];
    return { url: urlOf(file), ...rest };
  };
  const list = GROUPS.flatMap(([group, dir, ids]) => ids.map((id) => {
    const text = read(`kanon/examples/${dir}${id}.kn`), ref = original(id);
    return { id, group, title: text.match(/^\/\/ (.*?)(?:：|，|$)/m)[1], pic: ref ? undefined : thumbnail(id, text, LIB), ref, text };
  }));
  for (const [id, name] of Object.entries(BARE)) {
    const title = `${name}${/\w$/.test(name) ? ' ' : ''}标志`;
    list.push({ id, group: 'Logo', bare: true, title, ref: original(id), text: `// ${title}：还没有作法\n// 从 P、Q 两个点开始\n` });
  }
  return list;
}

/* ── Kanon、Skill 两页的正文 ── */
const SKILL = read('skill/SKILL.md').replace(/^---\n[\s\S]*?\n---\n+/, ''); // 开头那段是给 Skill 目录看的，聊天窗口用不上
const GUIDE = read('kanon/guide.md');
const [guideIntro, guideBody] = markdown(GUIDE).split(/\n(?=<h3>)([\s\S]*)/); // 开头的标题和一句话放在按钮上面
const PAGES = { '<!--@skill-->': markdown(SKILL), '<!--@guide-intro-->': guideIntro, '<!--@guide-->': guideBody };

/* ── 拼网页 ── */
const inScript = (text) => text.replace(/<\/script/g, '<\\/script');
const inJson = (data) => JSON.stringify(data).replace(/</g, '\\u003c');
function bundle(entry, more) { // 从 entry 开始，把引用到的都装成一段
  return esbuild.buildSync({ absWorkingDir: __dirname, entryPoints: [entry], bundle: true, format: 'iife', charset: 'utf8', write: false, ...more }).outputFiles[0].text;
}
function fill(html, parts) { // 网页里的每个记号换成对应的内容
  for (const [mark, text] of Object.entries(parts)) {
    if (html.split(mark).length !== 2) throw new Error(`网页里应该正好有一处 ${mark}`);
    html = html.replace(mark, () => text);
  }
  return html;
}

module.exports = { read, LIB, SKILL, GUIDE, PAGES, examples, inScript, inJson, bundle, fill };
