/* 排行榜：灰色的图案谁解锁得多，一样多就比谁的总步数少。分数怎么算见 tally.js。
 *
 * 每张图最少用了几步，记在 kanon.best.<编号>，跟着存档一起存上云，见 cloud.js。
 * 别人看得到昵称和头像，所以要用户自己点了才放上去；放上去以后，有进步就自动更新。
 * B站 限制次数：有进步才交一次，打开榜才拉一次。发布前的预览里交不了。 */
import { $, esc, store } from '../src/dom.js';
import { DOCS, Kanon, LIB } from '../src/data.js';
import { now } from '../src/state.js';
import { works } from '../src/timeline.js';
import { showShelf, whenPassed } from '../src/shelf.js';
import { note, popUp } from '../src/screen.js';
import { ready } from './sdk.js';
import { pack, unpack } from './tally.js';

const GOALS = DOCS.filter((d) => d.bare);          // 要解锁的那些
const FRESH = 10_000, LAG = 5000;                  // 刚拉过的多久之内不再拉；交上去以后，过多久榜上才有

/* ── 自己的成绩 ── */
const bestOf = (id) => +store.get(`kanon.best.${id}`) || 0;
function keep(id, n) { // 比原来的好才记。返回记了没有
  const old = bestOf(id);
  if (old && old <= n) return false;
  store.set(`kanon.best.${id}`, String(n));
  return true;
}
const mine = () => Object.fromEntries(GOALS.map(({ id }) => [id, bestOf(id)]).filter(([, n]) => n));
function recall() { // 有排行榜以前就画通过了的，把步数补上
  for (const { id } of GOALS) {
    if (bestOf(id) || !store.get(`kanon.done.${id}`)) continue;
    const r = Kanon.check(store.get(`kanon.${id}`) ?? '', LIB);
    if (r.status === 'pass' && r.strokes.length) keep(id, works(r.steps));
  }
}
function passed(d) { // 画通过了一张
  const old = bestOf(d.id), n = works(now.steps);
  if (!keep(d.id, n)) return;
  const joined = !!store.get('kanon.ranked'), text = `${old ? `${d.title}少用了 ${old - n} 步，现在 ${n} 步` : `解锁了${d.title}，用了 ${n} 步`}${joined ? '' : '。点奖杯看排行榜'}`;
  note(text, true);
  setTimeout(() => { if ($('note').textContent === text) note(''); }, 6000);
  if (joined) send();
}

/* ── 和 B站 来往 ── */
let list = null, me = null, got = 0, why = '';     // 榜；我在榜上的那一行；什么时候拉的；没拉到、没交成是为什么
let sent = -Infinity;                              // 刚交上去的分数。榜上要过几秒才有，这中间不用再交
const WHY = { not_logged_in: '登录 B站 以后才能放上去', user_denied: '没有同意用昵称和头像，就没放上去', unsupported: '这里放不上去，要在 B站 里打开' };
const because = (x) => (x?.code === 307044 ? '现在人多，过一会儿再试' : WHY[x?.type] ?? '没放上去，过一会儿再试');

async function send() { // 交成绩
  const result = pack(mine());
  why = '';
  try { await (await ready).submitScore(result); } catch (x) { why = because(x); return; }
  store.set('kanon.ranked', '1');
  me = { ranked: true, rank: 0, ...result }; sent = result.score; got = 0; // 名次要过几秒才有
  setTimeout(() => { if ($('rank').open) pull(); }, LAG);
}
async function pull() {
  if (Date.now() - got < FRESH) return;
  const toy = await ready;
  try {
    if (!toy) throw null;
    list = await toy.getRankList({ limit: 100, withScoreNote: true });
    me = await toy.getMyRank({ withScoreNote: true }).catch(() => null); // 没登录的看得了榜，没有自己的名次
    got = Date.now(); why = '';
  } catch { why = toy ? '榜没拉下来，过一会儿再打开' : '在 B站 里打开才有排行榜'; }
  if (me?.ranked) {
    for (const [id, n] of Object.entries(unpack(me).best)) if (GOALS.some((d) => d.id === id)) keep(id, n); // 换了手机，从榜上找回来
    if (me.score < sent) { me.rank = 0; got = 0; } else if (pack(mine()).score > me.score) await send(); // 榜上还是旧的，等一下再看；上次没交成的，补交
  }
  draw();
}

/* ── 画出来 ── */
function draw() {
  const { count, steps } = unpack(pack(mine())), place = me?.ranked && (me.rank ? `，第 <b>${me.rank}</b> 名` : '，已经放上去了，过几秒就有名次');
  $('me').innerHTML = count
    ? `<p>你解锁了 <b>${count}</b> / ${GOALS.length} 张，一共 <b>${steps}</b> 步${place || ''}</p>${place ? '' : '<button class="main" id="join">放上排行榜</button><small>大家会看到你的 B站 昵称和头像，以后有进步会自动更新</small>'}`
    : `<p>灰色的图案有 ${GOALS.length} 张，画通过一张就能上榜</p><button class="main" id="pickone">去挑一张</button>`;
  $('rankwhy').textContent = why || (!list ? '正在拉榜…' : list.length ? '' : '还没有人上榜');
  $('ranks').innerHTML = (list ?? []).map((one, i) => {
    const { count: n, steps: s } = unpack(one);
    return `<li${me?.ranked && one.rank === me.rank ? ' class="me"' : ''}><details data-i="${i}"><summary><b>${one.rank}</b><img${one.avatar ? ` src="${esc(one.avatar)}"` : ''} alt="" referrerpolicy="no-referrer" loading="lazy"><span>${esc(one.nickname)}</span><span>${n} 张</span><span>${s} 步</span></summary></details></li>`;
  }).join('');
}
function unfold(e) { // 点开一个人：解锁了哪几张，各用了几步。点开才画，免得一下子放上千张小图
  const box = e.target;
  if (!box.open || box.children.length > 1) return;
  const { best } = unpack(list[box.dataset.i]), had = GOALS.filter((d) => best[d.id]);
  box.insertAdjacentHTML('beforeend', `<ul>${had.map((d) => `<li><span class="pic">${d.pic}</span>${esc(d.title.replace(/ ?标志$/, ''))}<small>${best[d.id]} 步</small></li>`).join('')}</ul>`);
}

function showRank(e) { popUp($('rank'), e); recall(); draw(); pull(); }

export function mountRank() {
  if (!$('cup')) return;                           // 打包时没带 Logo 那一组，就没有要解锁的
  whenPassed(passed);
  $('cup').onclick = showRank;
  $('me').onclick = async (e) => {
    if (e.target.id === 'pickone') { $('rank').close(); showShelf(e); }
    if (e.target.id !== 'join') return;
    e.target.disabled = true; await send(); draw();
  };
  $('ranks').addEventListener('toggle', unfold, true); // toggle、error 不往上冒，在半路上接
  $('ranks').addEventListener('error', (e) => e.target.removeAttribute('src'), true); // 头像没载入，就留一个空的圆
}
