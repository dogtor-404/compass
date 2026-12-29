# Compass · 尺规手记

[中文](README.md) | **[Try it online](https://dogtor-404.github.io/compass/)**

Write a few lines of text and get a straightedge-and-compass drawing. A checker verifies every step with exact arithmetic, and the whole construction plays back one step at a time, so you can follow along on paper.

![The Kanon source of a six-petal flower on the left, playback at step 14 on the right](docs/studio.png)

I built this to teach myself straightedge-and-compass construction. Watching someone work out how a picture can be drawn with just these two tools is great fun, but when it was my turn, I never knew where to put the first line.

> The web app, the guides and the checker's messages are in Chinese for now. The language itself uses English keywords.

## Try it

Open the [online version](https://dogtor-404.github.io/compass/), or download [studio/index.html](studio/index.html) and double-click it. There is nothing to install.

- **New to this?** The tutorial walks you through drawing a vesica, the almond shape where two circles overlap. On a phone you tap the picture; on a computer you write five lines.
- **Would rather not type?** Press 动手画 (Draw by hand) and pick an action. It asks one question at a time, such as which point is the centre, and you answer by tapping the picture. The result is still a script, checked step by step like any other.
- **Want practice?** Click the thumbnail at the top right of the canvas. The greyed-out pictures have no construction yet. Draw one with nothing missing, nothing extra, and every line within 2% of the picture's diagonal, and it passes and turns to colour.
- **Have your own picture?** Click 新建 (New), pick an image, and compare your drawing with it as you write.
- **Want help from an AI?** Copy the Skill page and send it, along with your picture, to an AI that can read images. It will write a draft for you.

## How Kanon works

Kanon is a small language we designed for writing straightedge-and-compass constructions. The name comes from the Greek κανών, a straight rod or ruler, and later a standard to judge by. It has two goals: to be **easy to write**, and to make it possible to **check that a construction is legal**.

### Start from two points, one step per line

```js
a = circle(P, Q)       // centre P, through Q
b = circle(Q, P)       // centre Q, through P
C, D = meet(a, b)      // where the circles cross: C on top, D below

stroke arc(a, D, C)    // ink the right-hand arc
stroke arc(b, C, D)    // ink the left-hand arc
```

![Four stages: two points, two circles, two intersections, the finished vesica](docs/vesica.svg)

A blank sheet has only two points, `P` and `Q`, at distance 1. Just three statements can make anything new. They correspond to the straightedge, the compass, and the points where lines and circles cross:

| Statement | What it makes |
|---|---|
| `l = line(A, B)` | The line through A and B |
| `c = circle(O, A)`<br>`c = circle(O, dist(A, B))` | The circle centred at O through A<br>The circle centred at O with radius AB |
| `C, D = meet(x, y)` | Every intersection of two figures |

Once the lines and circles are there, `stroke` picks out the parts that form the finished outline. Everything left unstroked is a construction line.

### Illegal moves can't be written

- **No coordinates, lengths or angles.** Every point has to be built up from `P` and `Q`. To use a length, write `dist(A, B)`, which is setting your compass to two points you already have.
- **No arbitrary points.** You can't pick "some point on the circle". Only intersections count.
- **No ambiguous intersections.** `meet` returns all of them, in a fixed order. For two circles, stand at the first centre and face the second: the one on your left comes first. Replaying a file always picks the same point.

### Shorthand, to spare you the pain

Those three statements are enough to draw anything a compass and straightedge can, but the files would get very long. So there is shorthand:

| Shorthand | What it saves |
|---|---|
| `mirror(l) { … }` | Write only half of a symmetric figure |
| `rotate(O, A, B) { … }` | Write one copy of a figure that repeats around a centre. Each turn takes A to B, until it comes full circle |
| `midpoint(A, B)`, `perp_at(A, B, X)`, … | Midpoints, perpendiculars, parallels, reflections and translations from the [library](kanon/lib) |
| `divide(A, B, n)` | Split a segment into n equal parts |
| `def name(…) { … }` | Turn a repeated construction into your own function |

A six-petal flower, for example, needs only one petal:

```js
a = circle(P, Q)
b = circle(Q, P)
A, B = meet(a, b)
up = circle(A, P)
down = circle(B, P)

rotate(P, Q, A) {      // Q to A is 60°, so six copies
  stroke arc(up, P, Q)
  stroke arc(down, Q, P)
}
```

**Shorthand gets no special trust.** The checker expands all of it into lines, circles and intersections, verifies each step, and counts every line and circle used. The Batman example is 317 lines long and expands to 1,632 steps.

### What the checker does

1. **Reads the text.** Syntax, names, the number of intersections and the order of definitions. Mistakes here are all reported at once.
2. **Expands it.** Functions, `mirror` and `rotate` become basic steps, each remembering the line it came from.
3. **Redraws everything from scratch, checking as it goes.** Are these two points really different? Do these circles meet? Is the end of this arc on its circle? Does this assertion hold?

**The arithmetic is exact, with no decimal approximation.** Put P at (0, 0) and Q at (1, 0). Intersecting lines and circles never needs more than one square root at a time, so every coordinate you can construct can be written with integers, the four operations and square roots. Point C above is (1/2, √3/2), and that is what the checker stores, not 0.8660254.

So "looks the same" isn't good enough. √3 and 18817/10864 differ by about one part in a billion, which no pencil could ever show:

```js
assert 10864 * dist(C, D) == 18817 * dist(P, Q)
```

```
第 5 行  拒绝：断言不成立：10864 * dist(C, D) == 18817 * dist(P, Q)
(Line 5  rejected: the assertion does not hold)
```

### Three possible verdicts

| Verdict | Meaning |
|---|---|
| **Pass** (通过) | Every step is legal and every assertion holds |
| **Reject** (拒绝) | Something is miswritten, impossible to construct, or false. You get the line number |
| **Undecided** (无法判定) | The numbers grew past the computation limit, so there is no answer. **This is not a pass** |

For example, if you end one of the vesica's arcs at the circle's centre by mistake:

```
第 6 行  拒绝：P 不在圆 a 上（P 是它的圆心）
(Line 6  rejected: P is not on circle a; it is its centre)
```

Every point, line and circle remembers what it was made from and on which line. Click any stroke in the Studio and you can trace it all the way back to `P` and `Q`.

### What it doesn't do

- **It doesn't judge likeness.** The checker only decides whether the construction is legal. The Studio scores the likeness separately, by laying the line drawing over the original picture.
- **It doesn't promise the shortest way.** A file that passes may still have a simpler construction.
- **It can't beat the limits of the tools.** Trisecting an arbitrary angle and drawing a regular heptagon are impossible with straightedge and compass, so they can't be written in Kanon either.

To start writing, see the [guide](kanon/guide.md). For the full rules, grammar and design notes, see the [language specification](kanon/spec.md). Both are in Chinese.

### Using it from code

The checker is [a single file](kanon/checker.js) with no dependencies. It runs in browsers and in Node. From the project root:

```js
const fs = require('fs');
const Kanon = require('./kanon/checker.js');
const lib = JSON.parse(fs.readFileSync('kanon/lib/index.json', 'utf8'))
  .map((name) => ({ name, text: fs.readFileSync(`kanon/lib/${name}`, 'utf8') }));

const r = Kanon.check(fs.readFileSync('kanon/examples/vesica.kn', 'utf8'), lib);
console.log(r.status);          // pass
console.log(r.stats.circles);   // 2
console.log(Kanon.report(r));   // the same result as readable text, in Chinese
```

## What's in here

| Folder | Contents |
|---|---|
| [kanon/](kanon) | Language specification, guide, checker, library, examples and tests |
| [skill/](skill) | Instructions that teach an AI to work out a construction from a picture |
| [studio/](studio) | The web app: write, draw by hand, check, play back, compare with the original, export PNG and SVG |

## Development

```sh
node kanon/test/test.cjs      # language and checker
node skill/test.cjs           # examples and coordinates in the docs

cd studio && npm install
npm run build                 # rebuild studio/index.html
npm run toy                   # package the version for Bilibili Toy, studio/toy/dist/compass-toy.zip
npm test                      # scoring against the original picture, drafts drawn by hand
```

## Thanks

To [盖工搞咒语去了](https://space.bilibili.com/3546846825810023) (Gaigong) on Bilibili. The ten files in [kanon/examples/gaigong](kanon/examples/gaigong) follow the constructions in Gaigong's series [《古法画图》](https://space.bilibili.com/3546846825810023/lists/9103752?type=season) ("Drawing the Old Way"). Each file opens with the episode and the time the drawing starts. We transcribed them from the videos, so where they differ, trust the videos.

You can let an AI work out the construction for you. But as [Gaigong put it](https://www.bilibili.com/video/BV1uQh463E8V/?t=136), an AI doesn't lose any hair over it (so where's the fun?).

## License

The code, documentation and Kanon files are under the [MIT License](LICENSE). The logos and video stills in [studio/originals](studio/originals), used for comparison, are not covered. They belong to their respective owners, and their sources are listed in [index.json](studio/originals/index.json).
