/* 六层画布，从下到上是 静止的线、在动的线、成图、静止的描边点名字、在动的描边点名字、动手画时能点和正在点的。 */
import { $ } from '../dom.js';
import { size } from './camera.js';
import { theme } from './appearance.js';

const ALL = [...$('pic').children].map((c) => c.getContext('2d'));
export const [CURVE, CURVE_LIVE, FINAL, TOP, TOP_LIVE, HAND] = ALL;

export const wipe = (...layers) => layers.forEach((g) => { g.globalAlpha = 1; g.clearRect(0, 0, size.W, size.H); });

export function resize() { // 改画布大小会清掉画笔设置，所以每次都重设
  const d = Math.min(3, devicePixelRatio || 1), W = Math.round(size.W * d), H = Math.round(size.H * d);
  for (const g of ALL) {
    if (g.canvas.width !== W || g.canvas.height !== H) { g.canvas.width = W; g.canvas.height = H; }
    g.setTransform(d, 0, 0, d, 0, 0);
    g.font = theme.font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  }
}
