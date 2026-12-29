/* 导出图片：和画面用同一份验算结果，重新画成 SVG，再转成 PNG。 */
import outline from '../outline.js';
import { $, src } from './dom.js';
import { doc, shown } from './state.js';
import { bounds, finished, reach } from './canvas/geometry.js';
import { stop } from './player.js';

const INK = 'rgb(24,61,54)', PENCIL = 'rgb(75,140,166)'; // 总是白纸深墨，不跟深色模式走
const SUFFIX = { fill: '', line: '-线稿', aux: '-辅助线' };
let kind = 'fill';                                 // 成图 fill、线稿 line、带辅助线 aux
const num = (v) => +v.toFixed(5);

function sheet() { // → { W, H, text }，长边 2048 像素
  const q = finished(), bare = !shown.strokes.length, aux = kind === 'aux' || bare, b = bounds(true);
  const [x, y, w, h] = aux ? [b.x0, -b.y1, b.x1 - b.x0, b.y1 - b.y0] : q.box;
  const long = Math.max(w, h), pad = long * 0.07, thick = long * 0.006;
  const thin = aux ? auxiliary() : '';
  const body = bare ? '' : kind === 'fill' ? outline.svg(q, 'k', thick)
    : `<path d="${q.fill}${q.open}" fill="none" stroke="currentColor" stroke-width="${num(thick)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const fw = w + 2 * pad, fh = h + 2 * pad, k = 2048 / Math.max(fw, fh), W = Math.round(fw * k), H = Math.round(fh * k);
  const area = [x - pad, y - pad, fw, fh].map(num);
  return {
    W, H, text: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${area.join(' ')}" width="${W}" height="${H}" color="${INK}">`
      + `<rect x="${area[0]}" y="${area[1]}" width="${area[2]}" height="${area[3]}" fill="#fff"/>`
      + (thin && `<g fill="none" stroke="${PENCIL}" stroke-width="${num(thick / 3)}">${thin}</g>`) + `${body}</svg>`,
  };
}
function auxiliary() { // 辅助的直线和圆，直线和画面上一样长
  return shown.objects.filter((ob) => shown.own.has(ob.id) && ob.type !== 'point').map((ob) => {
    if (ob.type === 'circle') return `<circle cx="${num(ob.x)}" cy="${num(-ob.y)}" r="${num(ob.r)}"/>`;
    const [A, B] = reach(ob).map((t) => `${num(ob.x + t * ob.dx)} ${num(-ob.y - t * ob.dy)}`);
    return `<path d="M${A}L${B}"/>`;
  }).join('');
}

/* ── 预览 ── */
let latest = 0, urls = [], files = {};             // 第几次生成；正在用的网址；能存的文件
async function preview() {
  for (const b of $('kinds').children) { b.ariaPressed = b.dataset.kind === kind; b.disabled = !shown.strokes.length && b.dataset.kind !== 'aux'; }
  const mine = ++latest, name = `${doc.title}${SUFFIX[kind]}`, { W, H, text } = sheet();
  tell('正在生成…');
  const svg = new Blob([text], { type: 'image/svg+xml' }), svgUrl = URL.createObjectURL(svg);
  const png = await toPng(svgUrl, W, H), pngUrl = URL.createObjectURL(png);
  if (mine !== latest) return drop([svgUrl, pngUrl]); // 期间又换了样子
  $('shot').src = pngUrl;
  $('png').href = pngUrl; $('png').download = `${name}.png`;
  $('svg').href = svgUrl; $('svg').download = `${name}.svg`;
  tell(`${W} × ${H} 像素。按钮没反应时，长按或右键上面的图保存`);
  drop(urls); urls = [svgUrl, pngUrl]; files = { svg, png }; // 新的好了才作废旧的
}
async function toPng(url, W, H) {
  const img = new Image(W, H), c = document.createElement('canvas');
  img.src = url; await img.decode();
  c.width = W; c.height = H; c.getContext('2d').drawImage(img, 0, 0, W, H);
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}
const drop = (list) => list.forEach((url) => URL.revokeObjectURL(url));
const tell = (text) => { $('told').textContent = text; };
const refresh = () => preview().catch(() => tell('这张图没能生成出来，换一种样子试试'));

/* ── 保存 ── */
let saver = null; // 放在 claude.ai 上时，普通的下载会被拦住，要经过它的接口；自己电脑上打开就是普通下载
function save(e) {
  const { id } = e.currentTarget, data = files[id];
  if (!saver || !data) return;
  e.preventDefault();
  saver.save({ filename: $(id).download, data })
    .then(() => tell('已保存'), (x) => tell(x?.code === 'declined' ? '没有保存' : '没能保存，长按或右键上面的图保存'));
}
async function copyText() {
  try { await navigator.clipboard.writeText(src.value); tell('稿子已复制'); } catch { tell('没能复制，回到稿子里全选再复制'); }
}

export function mountExport() {
  $('save').onclick = () => { stop(); if (!shown.strokes.length) kind = 'aux'; $('out').showModal(); refresh(); };
  $('kinds').onclick = (e) => { if (e.target.dataset.kind) { kind = e.target.dataset.kind; refresh(); } };
  $('png').onclick = $('svg').onclick = save;
  $('copy').onclick = copyText;
  window.claude?.use?.('downloads')?.then((d) => { saver = d; }, () => {});
}
