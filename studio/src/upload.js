/* 新建：照着自己的一张图画。选文件、拖进来、粘贴都行。图存在浏览器里（见 mine.js），换上以后的事归 reference.js。
 * 只有网页版有。B站 Toy 里不能传图，不装这一个。 */
import { $, app, narrow } from './dom.js';
import { doc } from './state.js';
import { bring } from './reference.js';
import { turnTo, note } from './screen.js';
import { drawName, open } from './shelf.js';
import { pickName } from './editor.js';
import { create, givePicture } from './mine.js';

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

export function mountUpload() {
  const paper = $('paper');
  $('pick').onclick = () => $('file').click();
  $('file').onchange = (e) => { take(e.target.files[0]); e.target.value = ''; };
  paper.ondragover = (e) => { e.preventDefault(); paper.classList.add('drop'); };
  paper.ondragleave = () => paper.classList.remove('drop');
  paper.ondrop = (e) => { e.preventDefault(); paper.classList.remove('drop'); take(e.dataTransfer.files[0], true); };
  addEventListener('paste', (e) => { const file = e.clipboardData?.files[0]; if (file) { e.preventDefault(); take(file, true); } });
}
