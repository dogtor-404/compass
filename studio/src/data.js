/* 打包时装进网页的东西：检查器、评分、作图库、示例，还有 Skill 和 Kanon 写法的正文。放在 index.html 末尾的几个 script 标签里。 */
import { $, typing } from './dom.js';

export const { Kanon, Score } = window;
export const sourceOf = (id) => $(id).textContent;  // 后台线程要的是源码
export const { LIB, EXAMPLES, SKILL, GUIDE } = JSON.parse($('data').textContent);

export const BLANK = {
  id: 'blank', group: EXAMPLES[0].group, title: '空白稿', text: typing ? '// 给图形起个名字\n' : '// 从 P、Q 两个点开始\n', // 第一行就是名字，见 mine.js。不能打字的，写了也改不了
  pic: '<svg viewBox="-1 -1 3 2"><circle r=".07" fill="currentColor"/><circle cx="1" r=".07" fill="currentColor"/></svg>',
};
for (const d of EXAMPLES) d.pic ??= `<img src="${d.ref.url}" alt="">`; // 选图时看的小图：有原图就用原图，没有的用打包时画好的线稿
const VESICA = EXAMPLES.find((d) => d.id === 'vesica');
export const LESSON = { // 选图页上就是一张鱼膘形，点进去带着写一遍
  id: 'lesson', group: VESICA.group, title: VESICA.title, text: '// 教程：跟着画一个鱼膘形\n',
  pic: VESICA.pic,
};
export const DOCS = [LESSON, BLANK, ...EXAMPLES.filter((d) => d !== VESICA)];
