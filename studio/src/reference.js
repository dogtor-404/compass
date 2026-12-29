/* 参考图：每份稿子带着自己的那张，选了哪份就带出哪张；“新建”时放自己的。稿子或图变了就自动贴合、打分。
 * 图摆在哪里、什么时候垫到作图下面，见 canvas/underlay.js。
 *
 * ref（见 state.js）里有：url、img，own 是不是用户自己放的，w × h 比对时用的像素大小，k、a、x、y 摆放位置，
 * edge 图上的边缘（undefined 还在找，null 读不出来），some 边缘的取样，fresh 换了图还没贴合过，
 * sure 通过了，或者面积、线条有一半对得上，摆的位置才算准。
 * 有些原稿是照片，认不准边缘，在 originals/index.json 里另外写明：P、Q 是这两个点在图上的位置，
 * beside 是叠不上、只放在旁边看，note 是为什么不打分。 */
import { $, app, narrow } from './dom.js';
import { Score } from './data.js';
import { doc, now, shown, ref, setRef } from './state.js';
import { TAU, mix, sweepOf } from './canvas/geometry.js';
import { unit, toCanvas, follow, refit } from './canvas/camera.js';
import { onRef, place, shift } from './canvas/underlay.js';
import { draw, show } from './player.js';
import { ask, whenLost } from './judge.js';
import { turnTo, note } from './screen.js';
import { settle, drawName, open } from './shelf.js';
import { pickName } from './editor.js';
import { create, givePicture } from './mine.js';

/* ── 换图 ── */
let loads = 0;                                     // 第几次换图，慢回来的旧图不算
function load({ url, ...given }) {
  const img = new Image(), mine = ++loads;
  img.onload = () => {
    if (mine !== loads) return;
    const w = img.naturalWidth || 1000, h = img.naturalHeight || 1000, long = Math.max(w, h), s = Math.max(600, Math.min(1000, long)) / long;
    const on = (p) => p?.map((v) => v * s);
    setRef({ ...given, url, img, w: Math.round(w * s), h: Math.round(h * s), P: on(given.P), Q: on(given.Q) });
    $('refimg').src = $('aside').src = url; $('refimg').width = ref.w; $('refimg').height = ref.h;
    if (shown) place();
    drawRow();
    if (ref.note) match(); else findEdge();
  };
  img.src = url;
}
function remove() { loads++; setRef(null); $('under').style.clipPath = ''; match(); drawRow(); }
export function bring(original) { // 换了稿子：带出它的那张图
  if (ref) remove();
  if (original) load(original);
}

/* ── 新建：照着自己的一张图画 ── */
async function take(file, here) { // here：拖进来、粘贴进来的，现在这份是自己写的又还没有图，就放进这一份
  if (!file?.type.startsWith('image/')) return;
  const url = await shrink(file).catch(() => null);
  if (!url) return note('这个文件打不开，换一张 PNG 或 JPG 试试');
  if (app.dataset.page !== 'studio') location.hash = '#studio'; // 从 Skill 页点的
  if (here && doc.mine && !doc.mine.url) { givePicture(doc, url); drawName(); bring(doc.ref); return turnTo('paper'); }
  open(create(url).id);
  if (!narrow.matches) pickName();                 // 接着就能写名字，或者整份贴进来
}
const SMALL = 400_000;                             // 网址这么长以内算小图，照原样存
async function shrink(file) { // 要存进浏览器，地方有限：大图缩到长边 1000 像素，比对也只用这么大
  const raw = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = raw; });
  if (raw.length <= SMALL) return raw;
  const w = img.naturalWidth || 1000, h = img.naturalHeight || 1000, k = Math.min(1, 1000 / Math.max(w, h));
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  g.drawImage(img, 0, 0, c.width, c.height);
  const png = c.toDataURL('image/png');
  if (png.length <= SMALL) return png;
  g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); // 照片存 JPG，透明的地方垫白
  return c.toDataURL('image/jpeg', 0.9);
}

function drawRow() { // 画面下面那一条：和参考图比的结果。稿子有错的，最左边先说有错（见 verify.js）
  $('drop').hidden = $('refimg').hidden = $('aside').hidden = !ref;
  putRate(''); $('tip').textContent = '';
  follow(); refit(); show();
}

function findEdge() { // 换了参考图就找一次边缘，找到了再比对
  const mine = ref, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  c.width = mine.w; c.height = mine.h;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  try {
    g.drawImage(mine.img, 0, 0, c.width, c.height);
    ask({ px: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height }, (edge) => {
      if (ref === mine) { mine.edge = edge; match(true); }
    });
  } catch { mine.edge = null; }
  match(true);
}

/* ── 贴合和打分 ── */
let later = 0, turn = 0, working = false;          // turn：第几次要求比对，算完发现又变了就重来
export function match(fresh) { // 稿子或参考图变了，就重新对好位置、打分。fresh：换了图，原来的位置不算数
  clearTimeout(later); turn++;
  if (!ref) return;
  if (ref.note) { $('tip').textContent = ref.note; return draw(); }
  if (fresh) ref.fresh = true;
  const el = $('rate');
  if (!now) { el.classList.add('old'); return; }   // 正在验算
  const why = whyNot();
  if (why) { putRate(why); $('tip').textContent = ''; draw(); return; }
  if ($('ref').matches('.said')) el.classList.add('old'); else el.textContent = '正在比对…';
  later = setTimeout(compare, 120, turn);
}
function whyNot() { // 现在为什么比不了；比得了就是空的
  if (ref.edge === null) return '这张图读不出来，没法比';
  if (!ref.edge) return '正在找参考图的边缘…';
  if (!ref.edge.at.length) return '参考图上找不到边缘';
  if (now.status !== 'pass' || shown !== now) return '改好了再和原图比';
  if (!shown.steps.length) return '写出作法，就自动和这张图比';
  return shown.strokes.length ? '' : '没有描边，没有轮廓可比';
}
function compare(mine, again, first = ref.fresh) { // again：刚按大小对过一次，再细调
  if (working) return;                             // 上一次还没算完，算完会再来
  working = true;
  ask({ pts: trace(), open: loose(), lean: -ref.a, keep: !ref.fresh }, ({ best, here }) => {
    working = false;
    if (mine !== turn) return match();
    const move = ref.fresh || again || best.score * best.hit > here.score * here.hit + 0.005; // 差不多就不动，免得跳来跳去
    if (move) { shift(best); ref.fresh = false; }
    if (move && !again && Math.abs(Math.log(best.zoom)) > 0.1) return compare(mine, true, first); // 放大了许多，原来取的点就太稀，量不准：重新取点
    const r = move ? best : here;
    ref.sure = !Score.lack(r) || r.area >= 0.5 || (r.hit >= 0.5 && r.cover >= 0.5);
    drawScore(r, first);
    refit(); draw();
  });
}
function trace() { // 沿描边一点挨一点地取，换成参考图上的像素位置
  const out = [], gap = (0.8 * ref.k) / unit.x, put = (x, y) => { const c = onRef(toCanvas(x, y)); out.push(c.x - 0.5, c.y - 0.5); };
  for (const s of shown.strokes) {
    const on = shown.objects[s.on];
    if (s.shape === 'segment') {
      const [A, B] = s.ends.map((id) => shown.objects[id]), n = Math.ceil(Math.hypot(B.x - A.x, B.y - A.y) / gap);
      for (let i = 0; i <= n; i++) put(mix(A.x, B.x, i / n), mix(A.y, B.y, i / n));
    } else {
      const [from, sweep] = s.shape === 'circle' ? [0, TAU] : sweepOf(s), n = Math.ceil((sweep * on.r) / gap);
      for (let i = 0; i <= n; i++) put(on.x + on.r * Math.cos(from + (sweep * i) / n), on.y + on.r * Math.sin(from + (sweep * i) / n));
    }
  }
  return out;
}
function loose() { // 描边有没有悬空的头：不在别的描边上，轮廓可能就没闭合
  const near = 1e-6, ob = (id) => shown.objects[id];
  const touches = (p, s) => {
    const on = ob(s.on);
    if (s.shape === 'segment') {
      const [A, B] = s.ends.map(ob), dx = B.x - A.x, dy = B.y - A.y, t = Math.max(0, Math.min(1, ((p.x - A.x) * dx + (p.y - A.y) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(p.x - A.x - t * dx, p.y - A.y - t * dy) < near;
    }
    if (Math.abs(Math.hypot(p.x - on.x, p.y - on.y) - on.r) > near) return false;
    if (s.shape === 'circle') return true;
    const [from, sweep] = sweepOf(s), a = (Math.atan2(p.y - on.y, p.x - on.x) - from + 2 * TAU) % TAU;
    return a < sweep + near / on.r || a > TAU - near / on.r;
  };
  return shown.strokes.some((s) => s.shape !== 'circle' && s.ends.some((id) => !shown.strokes.some((o) => o !== s && touches(ob(id), o))));
}
function putRate(html, cls = '') { // cls：bad、good 是有结论了；空的是还没有，只说为什么
  $('rate').innerHTML = html; $('rate').className = cls; $('ref').classList.toggle('said', !!cls);
}
const percent = (v) => `${(Math.floor(v * 1000) / 10).toFixed(1)}%`; // 只舍不入，显示 95.0% 就一定到了 95%
const fine = (v) => `${(v * 100).toFixed(2)}%`, about = (v) => (v < 0.01 ? '不到 1% ' : ` ${Math.round(v * 100)}% `);
const LACK = { // 未通过的，差在哪
  missed: (r) => `原图还有${about(r.missed)}没画到`, extra: (r) => `多画了${about(r.extra)}`, off: (r) => `有${about(Math.max(r.extra, r.missed))}对不上原图`,
  open: () => '轮廓还没闭合', area: (r) => `叠起来只有${about(r.area)}重合`,
};
function drawScore(r, first) { // 结论只有一个：通过，还是未通过、差在哪。各项数字写在旁边的小字里，意思见 ../score.js
  const el = $('rate'), lack = Score.lack(r), lost = !ref.sure && r.hit < 0.5 && r.cover < 0.5;
  putRate(lack ? `<b>未通过</b> ${lost ? '还对不上' : LACK[lack](r)}` : '<b>✓ 通过</b>', lack ? 'bad' : 'good');
  settle(!lack);
  el.title = `该画的都画到，没有多画，轮廓接上，每条线离原图不超过图案对角线的 2%，就算通过。重合：两个图形叠起来，重合的面积除以合起来的面积。参考图按 ${ref.w} × ${ref.h} 像素比对`;
  $('tip').textContent = lost ? '接着改稿子，会自动重新比' : [
    `${r.area === null ? '' : `重合 ${percent(r.area)}，`}${/missed|extra|off/.test(lack) ? '其余' : ''}线条平均偏 ${fine(r.mean)}，最多偏 ${fine(r.most)}`,
    lack !== 'extra' && r.extra >= 0.005 && `${lack ? '' : '另外'}描边有 ${percent(r.extra)} 对不上原图`,
    lack !== 'missed' && r.missed >= 0.005 && `原图还有 ${percent(r.missed)} 没画到`,
    r.area === null && lack !== 'open' && `${r.why}，不算重合`,
    first && ref.own && lack === 'missed' && r.missed > 0.1 && '没画到的要是文字、边框，裁掉更准',
  ].filter(Boolean).join('；');
}

export function mountReference() {
  const paper = $('paper');
  $('pick').onclick = () => $('file').click();
  $('file').onchange = (e) => { take(e.target.files[0]); e.target.value = ''; };
  $('drop').onclick = remove;
  paper.ondragover = (e) => { e.preventDefault(); paper.classList.add('drop'); };
  paper.ondragleave = () => paper.classList.remove('drop');
  paper.ondrop = (e) => { e.preventDefault(); paper.classList.remove('drop'); take(e.dataTransfer.files[0], true); };
  addEventListener('paste', (e) => { const file = e.clipboardData?.files[0]; if (file) { e.preventDefault(); take(file, true); } });
  whenLost(() => { working = false; if (ref && !ref.note) findEdge(); });
}
