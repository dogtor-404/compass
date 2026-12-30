/* B站 Toy 版的入口。页面和组件都是网页版的（../src），这里换掉几处，再加上几样 Toy 才有的。打包见 build.cjs。
 *
 *   old.js     旧手机浏览器缺的方法        links.js  跳到 B站 的视频、空间
 *   sdk.js     B站 的接口，存相册          cloud.js  存档，本机一份、云端一份
 *   words.js   打的字先过检测              toy.css   和网页版不一样的样式
 *   rank.js    排行榜                      tally.js  排行榜的分数怎么算
 *
 * 和网页版差在哪：不能放自己的图；只有浅色，发布时“展示主题”选浅色；原图单独放成文件，不塞在网页里。 */
import './old.js';
import { $, src, store } from '../src/dom.js';
import { load, quietly } from './cloud.js';
import { mountSdk } from './sdk.js';
import { mountLinks } from './links.js';
import { mountWords } from './words.js';
import { mountRank } from './rank.js';
import { LESSON } from '../src/data.js';
import { doc } from '../src/state.js';
import { readTheme } from '../src/canvas/appearance.js';
import { mountGestures } from '../src/canvas/gestures.js';
import { mountScreen } from '../src/screen.js';
import { mountEditor } from '../src/editor.js';
import { mountKeys } from '../src/keys.js';
import { mountPlayer } from '../src/player.js';
import { mountCard } from '../src/card.js';
import { mountReference } from '../src/reference.js';
import { mountExport } from '../src/export.js';
import { mountShelf, open, resume } from '../src/shelf.js';
import { mountPages } from '../src/pages.js';
import { mountLesson, firstId } from '../src/lesson.js';
import { mountHand } from '../src/hand/hand.js';

readTheme();
mountLinks(); mountWords();
mountScreen(); mountEditor(); mountKeys(); mountPlayer(); mountCard();
mountGestures(); mountReference(); mountExport(); mountShelf(); mountPages(); mountLesson(); mountHand(); mountRank(); mountSdk();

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
