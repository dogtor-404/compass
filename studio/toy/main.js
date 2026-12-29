/* B站 Toy 版的入口。组件都是 ../src 里的，这里只装用得着的，再加上几样 Toy 才有的。打包见 build.cjs。
 *
 *   old.js     旧手机浏览器缺的方法        reader.js  稿子只能看，点一行画面就走到那一步
 *   sdk.js     B站 的接口：跳转、存相册    cloud.js   存档，本机一份、云端一份
 *   toy.css    和网页版不一样的样式        index.html 页面。教程、画面、选图这几块从 ../src/index.html 里取
 *
 * 和网页版差在哪：不能打字、不能放自己的图（Toy 里放开这些要另外申请），没有 Kanon、Skill 两页；
 * 只有浅色，发布时“展示主题”选浅色；原图单独放成文件，不塞在网页里。 */
import './old.js';
import { $, src, store } from '../src/dom.js';
import { mountReader } from './reader.js';
import { load, quietly } from './cloud.js';
import { mountSdk } from './sdk.js';
import { LESSON } from '../src/data.js';
import { doc } from '../src/state.js';
import { readTheme } from '../src/canvas/appearance.js';
import { mountGestures } from '../src/canvas/gestures.js';
import { mountScreen, popUp } from '../src/screen.js';
import { mountEditor } from '../src/editor.js';
import { mountPlayer, stop } from '../src/player.js';
import { mountCard } from '../src/card.js';
import { mountReference } from '../src/reference.js';
import { mountExport } from '../src/export.js';
import { mountShelf, open, resume } from '../src/shelf.js';
import { mountLesson, firstId } from '../src/lesson.js';
import { mountHand } from '../src/hand/hand.js';

readTheme();
mountScreen(); mountEditor(); mountReader(); mountPlayer(); mountCard();
mountGestures(); mountReference(); mountExport(); mountShelf(); mountLesson(); mountHand(); mountSdk();
$('info').onclick = (e) => { stop(); popUp($('about'), e); };

/* 等存档到了再打开，免得打开了又换。网慢就先开着，到了再对一遍 */
const PATIENCE = 1500;
let touched = false;
addEventListener('pointerdown', () => { touched = true; }, { capture: true, once: true });
function catchUp() { // 还没动过，就按存档打开；动过了，只在手上这一份别处改过时换成新的
  const id = touched ? doc.id : firstId(), kept = store.get(`kanon.${id}`);
  if (id !== doc.id || (doc !== LESSON && kept !== null && kept !== src.value)) open(id);
}
const cloud = load().catch(() => false), late = new Promise((ok) => { setTimeout(ok, PATIENCE, 'late'); });
const slow = setTimeout(() => { $('word').textContent = '正在打开…'; }, 400);
Promise.race([cloud, late]).then((got) => { clearTimeout(slow); quietly(resume); if (got === 'late') cloud.then((ok) => { if (ok) catchUp(); }); });
