/* 存档。Toy 装在别的网页的框里，浏览器里存的说没就没，所以登录了 B站 的，在云端再存一份，换个手机也接得上。
 *
 * 管的是 kanon. 开头的：改过的稿子、画通过没有、最少用了几步、上次看到哪。每样记着什么时候改的，两边不一样就留新的；
 * 删掉的也记一阵子，免得又从别的手机上冒出来。
 *
 * 云端一条最多 1024 字节，一共 128 条。零碎的合成一份，叫 rest；稿子各是一份，长了切成几段：
 *   键是“名字_第几段”，值是“什么时候改的 一共几段 内容”。几段的时间对不上，就是只存进去一半，不算。
 * 用户写的字，过了 B站 的检测才存上去；没过的，云端还留着原来那份。 */
import { store } from '../src/dom.js';
import { refresh } from '../src/mine.js';
import { ready } from './sdk.js';
import { look, trust, verdict } from './words.js';

const PART = 960, ROOM = 120, SHORT = 40;          // 一段最多多少字节；最多用多少条；多短的算零碎
const SOON = 3000, WAIT = 20_000;                  // 换了一份、画通过了，过一会儿就存；平时隔久一点，B站 限制次数
const FORGET = 90 * 86400_000;                     // 删掉的记多久

/* ── 本机 ── 都在 all 里，浏览器让存就再存进 localStorage */
const all = new Map();                             // 名字 → { t 什么时候改的, v 内容，删掉的是 null, kept 本机存进去没有 }
const { get, set } = store;                        // 原来的，直接读写 localStorage
const isMine = (name) => /^my-\w+$/.test(name), isScript = (name) => !/^(doc|nolesson|ranked|(done|best)\..*)$/.test(name);

function read() {
  let times = {};
  try { times = JSON.parse(get('kanon.times')) || {}; } catch {}
  for (const [name, t] of Object.entries(times)) all.set(name, { t, v: get(`kanon.${name}`), kept: true });
}
function put(name, t, v) {
  const one = { t, v, kept: false };
  all.set(name, one);
  one.kept = set(`kanon.${name}`, v) && set('kanon.times', JSON.stringify(Object.fromEntries([...all].map(([k, x]) => [k, x.t]))));
}
function listMine() { // “我的”有哪几份，不另外存：编号里就是新建的时间，见 ../src/mine.js
  const ids = [...all].filter(([name, one]) => isMine(name) && one.v !== null).map(([name]) => name);
  return JSON.stringify(ids.map((id) => ({ id, time: parseInt(id.slice(3), 36) })).sort((a, b) => b.time - a.time));
}

let auto = false;
export function quietly(what) { auto = true; what(); auto = false; } // 这中间记下的是自动摆出来的，不是用户挑的，云端有就听云端的

store.get = (key) => (key === 'kanon.mine' ? listMine() : all.get(key.slice(6))?.v ?? null);
store.set = (key, v) => {
  const name = key.slice(6);
  if (name === 'mine') return true;
  if (v !== (all.get(name)?.v ?? null)) { put(name, auto ? 0 : Date.now(), v); later(/^(doc|ranked|(done|best)\..*)$/.test(name) ? SOON : WAIT); }
  return on || v === null || all.get(name).kept;   // 存进去没有
};
store.help = '登录 B站 以后会自动存';

/* ── 云端 ── */
let toy = null, on = false;                        // on：登录了，云端能用
const have = new Map();                            // 云端现在有的：键 → 值
const up = new Map();                              // 云端那一份：名字 → { t, v }

export async function load() { // 取回来，和本机的合在一起。返回有没有取到
  toy = await ready;
  const got = await toy.getCloudStorage(), sheets = new Map();
  on = true;
  try { toy.onPageClose(save); } catch {}           // 只有 App 里有
  for (const [key, value] of Object.entries(got)) {
    const [, name, i] = key.match(/^(.+)_(\d+)$/) ?? [], [, t, n, text] = value.match(/^(\w+) (\d+) ([^]*)$/) ?? [];
    if (!name || !t) continue;
    have.set(key, value);
    if (!sheets.has(name)) sheets.set(name, []);
    sheets.get(name)[i] = { t, n: +n, text };
  }
  for (const [name, parts] of sheets) {
    const { t, n } = parts[0] ?? {}, whole = Array.from({ length: n ?? 0 }, (_, i) => parts[i]);
    if (!n || whole.some((p) => p?.t !== t)) continue;
    const text = whole.map((p) => p.text).join('');
    if (name !== 'rest') merge(name, parseInt(t, 36), text); else for (const [k, [at, v]] of Object.entries(JSON.parse(text))) merge(k, at, v);
  }
  refresh();
  later(SOON);                                     // 本机有、云端没有的，补上去
  return true;
}
function merge(name, t, v) {
  up.set(name, { t, v });
  if (v !== null && isScript(name)) trust(v);       // 存上去之前查过了
  const one = all.get(name), stays = name.startsWith('best.') ? +one?.v <= +v : one?.t >= t; // 用了几步，留少的，不看新旧
  if (!stays) put(name, t, v);
}

const clean = (name, { v }) => v === null || !isScript(name) || verdict(v); // 能不能存上去。还没查过的是 undefined
async function vet() { // 没查过的合在一起查一遍，见 words.js。返回查成了没有
  for (let left; (left = [...all].filter(([name, one]) => clean(name, one) === undefined)).length;) {
    try { await look(left.map(([, one]) => one.v).join('\n')); } catch { return false; }
  }
  return true;
}
function wanted() { // 云端该是什么样子：out 是键 → 值，laid 是里面有哪几份。放不下的时候，留新改的
  const out = new Map(), laid = new Map(), rest = {}, sheets = [];
  const lay = (name, t, text) => {
    const parts = split(text), fits = out.size + parts.length <= ROOM;
    if (fits) parts.forEach((p, i) => out.set(`${name}_${i}`, `${t.toString(36)} ${parts.length} ${p}`));
    return fits;
  };
  for (const [name, newest] of all) {
    const one = clean(name, newest) ? newest : up.get(name);
    if (!one || (one.v === null && Date.now() - one.t > FORGET)) continue;
    if (one.v === null || one.v.length < SHORT) { rest[name] = [one.t, one.v]; laid.set(name, one); } else sheets.push([name, one]);
  }
  if (Object.keys(rest).length) lay('rest', Math.max(...Object.values(rest).map(([t]) => t)), JSON.stringify(rest));
  for (const [name, one] of sheets.sort((a, b) => b[1].t - a[1].t)) if (lay(name, one.t, one.v)) laid.set(name, one);
  return { out, laid };
}

function split(text) { // 切成几段，每段最多 PART 字节。引号、换行在 JSON 里占两个
  const out = [''];
  let size = 0;
  for (const c of text) {
    const code = c.codePointAt(0), n = code > 0xffff ? 4 : code > 0x7ff ? 3 : code > 0x7f || /[\n"\\]/.test(c) ? 2 : 1;
    if (size + n > PART) { out.push(''); size = 0; }
    out[out.length - 1] += c; size += n;
  }
  return out;
}

let timer = 0, due = 0, slow = 1, busy = false, again = false; // slow：B站 说太频繁了，就放慢几倍
function later(ms) {
  const at = Date.now() + ms * slow;
  if (!on || (timer && at >= due)) return;
  clearTimeout(timer); due = at; timer = setTimeout(save, ms * slow);
}
async function save() { // 只送变了的
  clearTimeout(timer); timer = 0;
  if (!on) return;
  if (busy) { again = true; return; }
  busy = true;
  const vetted = await vet(), { out: next, laid } = wanted();
  const items = Object.fromEntries([...next].filter(([k, v]) => have.get(k) !== v)), gone = [...have.keys()].filter((k) => !next.has(k));
  const send = async () => { if (!Object.keys(items).length) return; await toy.setCloudStorage(items); for (const k in items) have.set(k, items[k]); };
  const drop = async () => { if (!gone.length) return; await toy.removeCloudStorage(gone); gone.forEach((k) => have.delete(k)); };
  const rest = () => { slow = Math.min(slow * 2, 32); later(WAIT); }; // 歇一会儿再试
  try {
    if (new Set([...have.keys(), ...next.keys()]).size > ROOM) { await drop(); await send(); } else { await send(); await drop(); } // 快满了才先删
    laid.forEach((one, name) => up.set(name, one));
    if (vetted) slow = 1; else rest();
  } catch (x) {
    if (/not_logged_in|user_denied|unsupported/.test(x?.type)) on = false; else rest();
  }
  busy = false;
  if (again) { again = false; save(); }
}

read();
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); }); // 离开的时候马上存。关得太快会来不及，所以平时也隔一阵存一次
addEventListener('pagehide', save);
