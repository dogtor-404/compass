# 尺规手记 · Compass

[English](README.en.md) ｜ **[在线玩](https://dogtor-404.github.io/compass/)**

写几行文本，用直尺和圆规画出一张图。每一步合不合法，由检查器精确验算；整个画法可以一步步播放，跟着在纸上画出来。

![左边是六瓣花的 Kanon 稿子，右边正播放到第 14 步](docs/studio.png)

做这个项目，是为了帮我自己学尺规作图。看别人推图（从一张图反推出尺规作法）很过瘾，轮到自己，却不知道第一笔该落在哪。

## 怎么玩

打开[在线版](https://dogtor-404.github.io/compass/)，或者下载 [studio/index.html](studio/index.html) 双击打开，不用安装。

- **没画过**：跟着教程写五行，画出一个鱼膘形。
- **想练手**：点画面右上角的小图，里面灰色的图案都还没有作法，可以自己去画。画得够准，它就会变成彩色。
- **想画自己的图**：点“新建”，放上你的图，一边写稿一边和原图对照。
- **想让 AI 帮忙**：把 Skill 页的内容和你的图一起发给能看图的 AI，它会写一份稿子给你。

## Kanon 怎么工作

Kanon 是我们自己设计的一门小语言，专门用来写尺规作图。名字来自希腊语 κανών，本义是直尺，后来引申为准则。它只有两个目的：**好写**，以及**能验证一份作法是不是合法的尺规作图**。

### 从两个点开始，一行画一步

```js
a = circle(P, Q)       // 圆心 P，过 Q
b = circle(Q, P)       // 圆心 Q，过 P
C, D = meet(a, b)      // 两圆的交点，C 在上，D 在下

stroke arc(a, D, C)    // 描右边的弧
stroke arc(b, C, D)    // 描左边的弧
```

![四步：两个点，两个圆，两个交点，描出鱼膘形](docs/vesica.svg)

空白图上只有 `P`、`Q` 两个点，它们的距离是 1。能作出新东西的只有三种写法，正好对应直尺、圆规和交点：

| 写法 | 作出什么 |
|---|---|
| `l = line(A, B)` | 过 A、B 的直线 |
| `c = circle(O, A)`<br>`c = circle(O, dist(A, B))` | 圆心 O、过 A 的圆<br>圆心 O、半径等于 AB 的圆 |
| `C, D = meet(x, y)` | 两个图形的全部交点 |

作好以后，用 `stroke` 从这些直线和圆上选出成品的轮廓。没有描到的都是辅助线。

### 不合法的画法，写不出来

- **不能写坐标、长度和角度。** 每个点都只能从 `P`、`Q` 一步步作出来。想用某个长度，就写 `dist(A, B)`，用圆规去量两个已有的点。
- **不能随便取一点。** 圆上、线上的任意点都不行，只能用交点。
- **交点不能含糊。** `meet` 一次给出全部交点，次序是固定的：两个圆相交，从第一个圆心看向第二个圆心，左手边的在前。所以同一份稿子每次重放，选到的都是同一个点。

### 语法糖：免得写得很痛苦

只用上面三种写法什么都能画，但会很长。所以有几种缩写：

| 写法 | 省了什么 |
|---|---|
| `mirror(l) { … }` | 对称的图只写一半 |
| `rotate(O, A, B) { … }` | 绕一圈重复的图只写一份。每次把 A 转到 B，转满一圈 |
| `midpoint(A, B)`、`perp_at(A, B, X)` 等 | [作图库](kanon/lib)里的中点、垂线、平行线、镜像、平移 |
| `divide(A, B, n)` | 把一条线段 n 等分 |
| `def 名字(…) { … }` | 把重复的作法写成自己的函数 |

比如六瓣花只要写一片花瓣：

```js
a = circle(P, Q)
b = circle(Q, P)
A, B = meet(a, b)
up = circle(A, P)
down = circle(B, P)

rotate(P, Q, A) {      // 从 Q 到 A 是 60°，转六次
  stroke arc(up, P, Q)
  stroke arc(down, Q, P)
}
```

**缩写没有特权。** 检查器会把它们全部展开成直线、圆和交点，再逐步验算，用掉的直线和圆照实计数。蝙蝠侠那份稿子有 317 行，展开后是 1632 步。

### 检查器怎么验算

检查器拿到稿子以后做三件事：

1. **看写法。** 语法、名字、交点个数、先后次序，有错就一次全部列出来。
2. **展开。** 函数、`mirror`、`rotate` 都变成基本步骤，并记住每一步来自哪一行。
3. **从头画一遍，每一步都算。** 两个点是不是重合，两个圆有没有交点，弧的端点在不在圆上，断言成不成立。

**它用精确的数去算，不用小数近似。** 取 P = (0, 0)、Q = (1, 0)，直线和圆的交点最多只要开一次平方，所以尺规能作出的每个坐标，都可以由整数、加减乘除和平方根写出来。上面的 C 点就是 (1/2, √3/2)，检查器里存的也是这个数，不是 0.8660254。

所以“看起来一样”骗不过它。√3 和 18817/10864 只差大约十亿分之一，画在纸上绝对分不出来：

```js
assert 10864 * dist(C, D) == 18817 * dist(P, Q)
```

```
第 5 行  拒绝：断言不成立：10864 * dist(C, D) == 18817 * dist(P, Q)
```

### 三种结论

| 结论 | 意思 |
|---|---|
| **通过** | 每一步都合法，每条断言都成立 |
| **拒绝** | 有地方写错、作不出来，或者断言不成立，会指出是哪一行 |
| **无法判定** | 算式太大，超出了计算上限，下不了结论。**不算通过** |

比如把鱼膘形的一段弧的端点错写成圆心：

```
第 6 行  拒绝：P 不在圆 a 上（P 是它的圆心）
```

每个点、线、圆都记着自己由谁作出、来自哪一行。所以在 Studio 里点任意一笔，都能一路追回到 `P`、`Q`。

### 它不管什么

- **不管像不像。** 检查器只看作法合不合法。像不像原图，由 Studio 把线稿和原图叠起来另外打分。
- **不管是不是最简。** 通过不代表没有更短的画法。
- **不能突破尺规的极限。** 三等分任意角、正七边形没有尺规作法，在 Kanon 里也写不出来。

想动手写，看 [Kanon 写法](kanon/guide.md)；完整规则、语法和设计取舍，看[语言规范](kanon/spec.md)。

### 在代码里用

检查器是[一个文件](kanon/checker.js)，没有依赖，浏览器和 Node 都能用。在项目根目录运行：

```js
const fs = require('fs');
const Kanon = require('./kanon/checker.js');
const lib = JSON.parse(fs.readFileSync('kanon/lib/index.json', 'utf8'))
  .map((name) => ({ name, text: fs.readFileSync(`kanon/lib/${name}`, 'utf8') }));

const r = Kanon.check(fs.readFileSync('kanon/examples/vesica.kn', 'utf8'), lib);
console.log(r.status);          // pass
console.log(Kanon.report(r));   // 通过 / 直线 0，圆 2，描边 2，展开后 5 步
```

## 目录

| 目录 | 内容 |
|---|---|
| [kanon/](kanon) | 语言规范、写法、检查器、作图库、示例和测试 |
| [skill/](skill) | 给 AI 用的推图 Skill：怎么拆图、怎么推作法 |
| [studio/](studio) | 网页：写稿、验算、播放、和原图对照、导出 PNG 和 SVG |

## 开发

```sh
node kanon/test/test.cjs      # 语言和检查器
node skill/test.cjs           # 文档里的例子和坐标

cd studio && npm install
npm run build                 # 重新打包 studio/index.html
npm test                      # 和原图对比的评分
```

## 感谢

谢谢 B站 UP 主[盖工搞咒语去了](https://space.bilibili.com/3546846825810023)。[kanon/examples/gaigong](kanon/examples/gaigong) 里的十份稿子，作法都来自盖工的[《古法画图》](https://space.bilibili.com/3546846825810023/lists/9103752?type=season)，每份开头都写着出自哪一集、从几分几秒开始画。稿子是照着视频整理的，有出入的地方，以盖工的视频为准。

也可以让 AI 帮你推图，但是就像[盖工说的](https://www.bilibili.com/video/BV1uQh463E8V/?t=136)那样，AI 又不掉头发（所以不好玩）。

## 许可

代码、文档和稿子用 [MIT 许可](LICENSE)。[studio/originals](studio/originals) 里用来对照的标志和视频截图不在其中，权利归各自的所有者，出处见 [index.json](studio/originals/index.json)。
