/* 参考图：换图、调浓淡，稿子或图变了就自动贴合、打分。图摆在哪里见 canvas/underlay.js。
 *
 * ref（见 state.js）里有：url、img，w × h 比对时用的像素大小，k、a、x、y 摆放位置，
 * edge 图上的边缘（undefined 还在找，null 读不出来），some 边缘的取样，fresh 换了图还没贴合过。 */
import { $ } from './dom.js';
import { doc, now, shown, ref, setRef } from './state.js';
import { TAU, mix, sweepOf } from './canvas/geometry.js';
import { unit, toCanvas, follow, refit } from './canvas/camera.js';
import { onRef, place, shift } from './canvas/underlay.js';
import { draw } from './player.js';
import { ask, whenLost } from './judge.js';
import { open } from './shelf.js';
import { turnTo, note } from './screen.js';

/* ── 换图 ── */
function load(url) {
  const img = new Image();
  img.onload = () => {
    const w = img.naturalWidth || 1000, h = img.naturalHeight || 1000, long = Math.max(w, h), s = Math.max(600, Math.min(1000, long)) / long;
    if (ref?.url.startsWith('blob:')) URL.revokeObjectURL(ref.url);
    setRef({ url, img, w: Math.round(w * s), h: Math.round(h * s) });
    $('refimg').src = url; $('refimg').width = ref.w; $('refimg').height = ref.h;
    if (shown) place();
    turnTo('paper'); drawRow(); findEdge();
  };
  img.onerror = () => note('这个文件打不开，换一张 PNG 或 JPG 试试');
  img.src = url;
}
const take = (file) => file?.type.startsWith('image/') && load(URL.createObjectURL(file));
function remove() { setRef(null); $('under').style.clipPath = ''; match(); drawRow(); }

function drawRow() { // 画面下面“参考图”那一条
  $('ref').hidden = $('refimg').hidden = !ref; drawFade();
  $('pickt').textContent = ref ? '换参考图' : '参考图'; $('pick').ariaLabel = $('pickt').textContent;
  $('rate').textContent = $('tip').textContent = $('rate').className = '';
  follow(); refit(); draw();
}
function drawFade() { $('refimg').style.opacity = $('op').value / 100; }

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
  if (fresh) ref.fresh = true;
  const el = $('rate');
  if (!now) { el.classList.add('old'); return; }   // 正在验算
  const why = whyNot();
  if (why) { el.textContent = why; el.className = $('tip').textContent = ''; draw(); return; }
  if (el.querySelector('b')) el.classList.add('old'); else el.textContent = '正在比对…';
  later = setTimeout(compare, 120, turn);
}
function whyNot() { // 现在为什么比不了；比得了就是空的
  if (ref.edge === null) return '这张图读不出来，算不了相似度';
  if (!ref.edge) return '正在找参考图的边缘…';
  if (!ref.edge.at.length) return '参考图上找不到边缘';
  if (now.status !== 'pass' || shown !== now) return '稿子通过后再算相似度';
  return shown.strokes.length ? '' : '没有描边，没有轮廓可比';
}
function compare(mine) {
  if (working) return;                             // 上一次还没算完，算完会再来
  working = true;
  const first = ref.fresh;
  ask({ pts: trace(), lean: -ref.a, keep: !first }, ({ best, here }) => {
    working = false;
    if (mine !== turn) return match();
    const move = ref.fresh || best.score * best.hit > here.score * here.hit + 0.005; // 差不多就不动，免得跳来跳去
    if (move) { shift(best); ref.fresh = false; }
    drawScore(move ? best : here, first);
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
const percent = (v) => `${(Math.floor(v * 1000) / 10).toFixed(1)}%`; // 只舍不入，显示 95.0% 就一定到了 95%
function drawScore(r, first) { // hit：描边有多少落在原图边缘上；cover：原图边缘有多少被画到
  const el = $('rate');
  el.innerHTML = `<b>${percent(r.score)}</b>边缘相似`; el.className = r.score >= 0.95 ? 'good' : '';
  el.title = `参考图按 ${ref.w} × ${ref.h} 像素比对，相差 ${r.tol.toFixed(1)} 像素以内算对上（图案对角线的 0.75%）`;
  const extra = first && r.hit > 0.9 && r.cover < 0.9 ? '。没画到的要是文字、边框，裁掉更准' : '';
  $('tip').textContent = r.hit < 0.5 && r.cover < 0.5 ? '还对不上，接着改稿子，会自动重新比'
    : `描边 ${percent(r.hit)} 落在原图边缘上，原图边缘 ${percent(r.cover)} 被画到${extra}`;
}

/* ── 示例图：一张六瓣花，手上没有参考图时用来试 ── */
function flower() {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = 1000; c.height = 800;
  g.fillStyle = '#e9b949'; g.fillRect(0, 0, 1000, 800);
  g.translate(530, 410); g.fillStyle = g.strokeStyle = '#7a1f2b'; g.lineWidth = 9;
  g.beginPath(); g.arc(0, 0, 300, 0, 7); g.stroke();
  for (let i = 0; i < 6; i++) {
    g.save(); g.rotate((i * Math.PI) / 3);
    g.beginPath(); g.arc(150, 259.8, 300, (-2 * Math.PI) / 3, -Math.PI / 3); g.arc(150, -259.8, 300, Math.PI / 3, (2 * Math.PI) / 3); g.fill();
    g.restore();
  }
  return c.toDataURL();
}
function tryDemo() {
  $('shelf').close();
  const url = flower();
  if (doc.id !== 'flower') open('flower');
  load(url);
}

export function mountReference() {
  const paper = $('paper');
  $('pick').onclick = () => $('file').click();
  $('file').onchange = (e) => { take(e.target.files[0]); e.target.value = ''; };
  $('drop').onclick = remove;
  $('op').oninput = drawFade;
  $('demo').onclick = tryDemo;
  paper.ondragover = (e) => { e.preventDefault(); paper.classList.add('drop'); };
  paper.ondragleave = () => paper.classList.remove('drop');
  paper.ondrop = (e) => { e.preventDefault(); paper.classList.remove('drop'); take(e.dataTransfer.files[0]); };
  addEventListener('paste', (e) => { const file = e.clipboardData?.files[0]; if (file) { e.preventDefault(); take(file); } });
  whenLost(() => { working = false; if (ref) findEdge(); });
}
