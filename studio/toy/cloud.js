/* 存档。Toy 装在别的网页的框里，浏览器里存的说没就没，所以登录了 B站 的，在云端再存一份，换个手机也接得上。
 *
 * 管的是 kanon. 开头的：改过的稿子、画通过没有、上次看到哪。每样记着什么时候改的，两边不一样就留新的；
 * 删掉的也记一阵子，免得又从别的手机上冒出来。
 *
 * 云端一条最多 1024 字节，一共 128 条。零碎的合成一份，叫 rest；稿子各是一份，长了切成几段：
 *   键是“名字_第几段”，值是“什么时候改的 一共几段 内容”。几段的时间对不上，就是只存进去一半，不算。 */
import { store } from '../src/dom.js';
import { refresh } from '../src/mine.js';
import { ready } from './sdk.js';

const PART = 960, ROOM = 120, SHORT = 40;          // 一段最多多少字节；最多用多少条；多短的算零碎
const SOON = 3000, WAIT = 20_000;                  // 换了一份、画通过了，过一会儿就存；平时隔久一点，B站 限制次数
const FORGET = 90 * 86400_000;                     // 删掉的记多久

/* ── 本机 ── 都在 all 里，浏览器让存就再存进 localStorage */
const all = new Map();                             // 名字 → { t 什么时候改的, v 内容，删掉的是 null, kept 本机存进去没有 }
const { get, set } = store;                        // 原来的，直接读写 localStorage
const isMine = (name) => /^my-\w+$/.test(name);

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
  if (v !== (all.get(name)?.v ?? null)) { put(name, auto ? 0 : Date.now(), v); later(/^(doc|done\..*)$/.test(name) ? SOON : WAIT); }
  return on || v === null || all.get(name).kept;   // 存进去没有
};

/* ── 云端 ── */
let toy = null, on = false;                        // on：登录了，云端能用
const have = new Map();                            // 云端现在有的：键 → 值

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
function merge(name, t, v) { if (!(all.get(name)?.t >= t)) put(name, t, v); }

function wanted() { // 云端该是什么样子。放不下的时候，留新改的
  const out = new Map(), rest = {}, sheets = [];
  for (const [name, { t, v }] of all) {
    if (v === null && Date.now() - t > FORGET) continue;
    if (v === null || v.length < SHORT) rest[name] = [t, v]; else sheets.push([name, t, v]);
  }
  const lay = (name, t, text) => {
    const parts = cut(text);
    if (out.size + parts.length <= ROOM) parts.forEach((p, i) => out.set(`${name}_${i}`, `${t.toString(36)} ${parts.length} ${p}`));
  };
  if (Object.keys(rest).length) lay('rest', Math.max(...Object.values(rest).map(([t]) => t)), JSON.stringify(rest));
  for (const [name, t, v] of sheets.sort((a, b) => b[1] - a[1])) lay(name, t, v);
  return out;
}
function cut(text) {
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
  const next = wanted(), items = Object.fromEntries([...next].filter(([k, v]) => have.get(k) !== v)), gone = [...have.keys()].filter((k) => !next.has(k));
  const send = async () => { if (!Object.keys(items).length) return; await toy.setCloudStorage(items); for (const k in items) have.set(k, items[k]); };
  const drop = async () => { if (!gone.length) return; await toy.removeCloudStorage(gone); gone.forEach((k) => have.delete(k)); };
  busy = true;
  try {
    if (new Set([...have.keys(), ...next.keys()]).size > ROOM) { await drop(); await send(); } else { await send(); await drop(); } // 快满了才先删
    slow = 1;
  } catch (x) {
    if (/not_logged_in|user_denied|unsupported/.test(x?.type)) on = false; else { slow = Math.min(slow * 2, 32); later(WAIT); }
  }
  busy = false;
  if (again) { again = false; save(); }
}

read();
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); }); // 离开的时候马上存。关得太快会来不及，所以平时也隔一阵存一次
addEventListener('pagehide', save);
