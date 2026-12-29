/* 入口：把各个组件接到页面上，再打开上次的稿子。打包见 ../build.cjs。
 *
 *   state.js      共用的状态，只能从那里改
 *   verify.js     验算，写结论和报错          timeline.js   把结果排成一步一步，写说明
 *   editor.js     代码区                      keys.js       代码区下面“加一步”的按钮
 *   player.js     播放，走到哪一步            card.js       点选图形后追到源码的卡片
 *   reference.js  参考图                      judge.js      像不像的后台计算
 *   upload.js     新建，放自己的图            mine.js       自己新建的稿子和图，存在浏览器里
 *   shelf.js      打开和更换稿子              export.js     导出图片
 *   lesson.js     教程，打开网页时带着写一遍  hand/         动手画，在图上点，不用打字
 *   pages.js      Kanon、Studio、Skill、About 四页，拷贝正文
 *   screen.js     页面布局、提示条            canvas/       镜头、画线、放名字、点选
 *   names.js      起没用过的名字
 *
 * B站 Toy 版用的是同一批组件，入口和多出来的几样在 ../toy。
 *
 * 组件之间可以互相引用。每个文件加载时只定义东西，挂事件都放在各自的 mount 函数里，
 * 由这里依次调用，所以谁先加载都一样。 */
import { src } from './dom.js';
import { readTheme } from './canvas/appearance.js';
import { forgetWidths } from './canvas/labels.js';
import { mountGestures } from './canvas/gestures.js';
import { mountScreen } from './screen.js';
import { mountEditor } from './editor.js';
import { mountKeys } from './keys.js';
import { mountPlayer, draw, place } from './player.js';
import { mountCard } from './card.js';
import { mountReference } from './reference.js';
import { mountUpload } from './upload.js';
import { mountExport, setSaver } from './export.js';
import { mountShelf, resume } from './shelf.js';
import { mountPages } from './pages.js';
import { mountLesson } from './lesson.js';
import { mountHand } from './hand/hand.js';

readTheme();
const recolor = () => { readTheme(); forgetWidths(); draw(); };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolor);
new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

mountScreen(); mountEditor(); mountKeys(); mountPlayer(); mountCard();
mountGestures(); mountReference(); mountUpload(); mountExport(); mountShelf(); mountPages(); mountLesson(); mountHand();

// 网页版换新版时，用 hot 把正在写的稿子、放到哪里带过去。自己电脑上打开时没有它，刷新后按标签页里记着的接上
const start = (d) => resume(d.id ? d : undefined), hot = window.claude?.hot;
hot?.snapshot?.(() => ({ ...place(), text: src.value }));
if (hot?.ready) hot.ready(start); else start(hot?.data ?? {});

window.claude?.use?.('downloads')?.then(setSaver, () => {}); // 放在 claude.ai 上时，存图要经过它的接口
