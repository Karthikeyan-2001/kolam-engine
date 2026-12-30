# kolam-engine

[Playground](https://karthikeyan-2001.github.io/kolam-engine/): change every setting, design your own kolam mirror by mirror, copy the tag, download an SVG, a PNG, a PDF to print and trace by hand, or a pen-plotter file.

A generator for **pulli (sikku) kolams**, the line drawings traced around a grid of dots on doorsteps across Tamil Nadu. It returns SVG path data. The core is pure TypeScript with no dependencies, no DOM and no clock: the same seed always gives the same kolam. A separate `<kolam-art>` element draws and animates it in the browser, `<kolam-frame>` weaves a border round your content, and `npx kolam-engine` draws from the command line.

It uses Gerdes' mirror-curve model. The line runs diagonally between the dots (pullis), mirrors between neighbouring dots bend it back, and a symmetric search merges the loops towards a single line.

## Install

```sh
npm install kolam-engine
```

## The `<kolam-art>` element

```html
<script type="module">
  import 'kolam-engine/element';
</script>

<kolam-art seed="Meena & Arjun" cols="7" draw="enter" label="Kolam for Meena and Arjun"></kolam-art>
```

Importing `kolam-engine/element` registers the tag. The bare specifier needs a bundler (Vite, webpack, esbuild and the like); without one, map it with an import map pointing at the installed file, e.g. `<script type="importmap">{"imports":{"kolam-engine/element":"./node_modules/kolam-engine/dist/element.js"}}</script>`, or load it from a CDN URL. It has no dependencies and works in any framework. The SVG and all animation CSS live in the element's shadow root, so the page needs no stylesheet. Importing it in Node or during server rendering does nothing.

Each attribute is also a property of the same name (`noDots` for `no-dots`, `singleLine` for `single-line`).

| Attribute | Default | Meaning |
|---|---|---|
| `seed` | `""` | Any string. The same seed always draws the same kolam, but different seeds can too (see [How different are they?](#how-different-are-they)) |
| `cols` | `5` | Dot grid columns |
| `rows` | same as `cols` | Dot grid rows |
| `grid` | `square` | `square`, `diamond`, `staggered`, `frame`, `circle`, `cross`, `star`, `heart`, `hexagon` or `triangle` (see [Grids](#grids)) |
| `thickness` | `1` | Rings of dots in a `frame` grid |
| `symmetry` | `d4` | `d4` (all four sides), `d2` (left/right and top/bottom), `d1` (left/right), `r4` and `r2` (a pinwheel: the same after a quarter or half turn) or `none`. One the grid cannot have falls back to a lower one |
| `pattern` | `scatter` | How the mirrors are laid out: `scatter`, `rings`, `diamonds` or `lattice` (see [Patterns](#patterns)) |
| `density` | `0.35` | Share of mirrors, 0 to 1 |
| `rounded` | absent | Present: the line turns in true circles round the dots, as a hand draws it, instead of hugging the corners. The design stays the same; `pointed` lines are not affected |
| `single-line` | absent | Present: always one unbroken line (see [One unbroken line](#one-unbroken-line)) |
| `mirrors` | absent | A [design code](#your-own-designs). It decides the whole design, so `seed`, `cols`, `rows`, `grid`, `thickness`, `symmetry`, `pattern` and `density` are not used |
| `line` | `round` | `round`, `pointed`, `double` or `chalk` (see [Line styles](#line-styles)) |
| `palette` | absent | Line colours separated by commas, one per loop in turn: `palette="#7a2e1f, teal"` |
| `fill` | absent | Colours for the areas round the pullis, one per ring from the centre in turn |
| `draw` | `none` | `none`, `enter`, `hand`, `loop` or `cycle` (see below) |
| `no-dots` | absent | Present: hide the pullis |
| `weight` | `2.2` | Line width in kolam units (dots are 24 apart). Dot radius is `max(1.6, weight × 0.95)` |
| `progress` | `1` | Below 1, draws only that fraction of the main loop: an unfinished kolam |
| `delay` | `0` | Milliseconds before `enter` or `hand` starts |
| `duration` | `2400`, `9000` for `hand` | Milliseconds for one trace in `enter` and `loop`, for the whole drawing in `hand` |
| `period` | `14000` | Milliseconds for one cycling design, start to finish. Values below 100 act as 100 |
| `label` | absent | Non-empty: the element is `role="img"` with this `aria-label`. `auto` writes one, like "Kolam, 7 by 7 dots, drawn in one unbroken line, mirrored left to right and top to bottom". Absent or empty: `aria-hidden="true"` |

Bad values never throw. Text that is not a number, and unknown `grid`, `symmetry`, `pattern`, `line` or `draw` values, fall back to the default. Colours the browser does not know are left out. A `mirrors` code that is not valid is ignored, and the seed draws instead. `cols`, `rows` and `density` are clamped by the core (`cols` and `rows` at least 1 and rounded down, `density` 0 to 1); the element clamps `progress` to 0 to 1 and `period` to at least 100. Other numbers (`weight`, `delay`, `duration`) are used as given.

### Drawing modes

- `none`: the finished kolam.
- `enter`: the pullis appear from the centre outwards, then each loop traces itself once.
- `hand`: one pen draws the whole kolam, one loop after another, slowing down in the turns and lifting between loops.
- `loop`: the lines trace and erase forever. Made for loaders.
- `cycle`: a design draws, holds and un-draws. Every `period` the element asks the engine for the next design, with the density varied a little. Each element plays its own series, so two with the same seed do not stay in step. With `mirrors`, the same design repeats.

### Styling

| Hook | Default | What it sets |
|---|---|---|
| `--kolam` | `currentColor` | Line colour |
| `--kolam-dot` | `currentColor` | Pulli colour |
| `--kolam-nib` | the line colour | The pen in `hand` |
| `--kolam-stagger` | `160ms` | Delay between loops in `enter` |
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | Easing of the pulli animations |
| `::part(svg)` | | The `<svg>` itself, for transforms and your own animation |
| `::part(nib)` | | The pen in `hand` |

`palette` and `fill` win over `--kolam`, and may use your own properties: `palette="var(--brand), var(--accent)"`.

```css
kolam-art { width: 240px; --kolam: #7a1f3d; --kolam-dot: #c8963e; }
kolam-art.spin::part(svg) { animation: turn 120s linear infinite; }
```

The host is `display: block`. The SVG fills its width and keeps the kolam's aspect ratio.

### Reduced motion

The element honours `prefers-reduced-motion: reduce` itself, because page CSS cannot reach into its shadow root. With reduced motion on, every animation is off, the finished kolam shows, and `cycle` stays on one design.

### Accessibility

A kolam is decorative by default and is hidden from assistive technology. Add `label` when it carries meaning.

## The `<kolam-frame>` element

Weaves a kolam border round whatever you put inside, fitted to its size and woven again when that changes.

```html
<script type="module">
  import 'kolam-engine/frame';
</script>

<kolam-frame seed="Meena & Arjun" single-line>
  <h1>You are invited</h1>
</kolam-frame>
```

It takes `seed`, `density`, `single-line`, `line`, `rounded`, `palette`, `fill`, `weight`, `no-dots` and `duration` as `<kolam-art>` does, and:

| Attribute | Default | Meaning |
|---|---|---|
| `size` | `24` | Distance between dots in CSS pixels, adjusted a little so whole dots fit |
| `thickness` | `1` | Rings of dots, 1 to 8 |
| `symmetry` | `d2` | `d4`, `d2`, `d1`, `r4`, `r2` or `none` |
| `draw` | `none` | `none` or `enter` |

`--kolam` and `--kolam-dot` colour it, and `--kolam-frame-gap` (default `12px`) sets the space between border and content. The border is hidden from assistive technology and never takes clicks.

## React, Vue and Svelte

The elements work in any framework. For typed attributes, import the entry for yours, which also registers both elements:

```ts
import 'kolam-engine/react'; // or 'kolam-engine/vue', 'kolam-engine/svelte'
```

In Vue, tell the compiler that they are custom elements: `compilerOptions: { isCustomElement: (tag) => tag.startsWith('kolam-') }`.

## Command line

```sh
npx kolam-engine --seed "Meena & Arjun" --cols 7 --single-line -o kolam.svg
npx kolam-engine --seed "Meena & Arjun" --format sheet --title "Meena & Arjun" -o practice.svg
```

`--format` is `svg`, `sheet` (a page to print and trace, with arrows; `--no-arrows` for a plain dotted line, `--no-guide` for the dots alone), `plot` (for pen plotters, in real millimetres), `code` or `json`. `npx kolam-engine --help` lists every option.

## Use the core directly

```ts
import { generateKolam, kolamSvg } from 'kolam-engine';

const kolam = generateKolam({ cols: 7, rows: 7, seed: 'Meena & Arjun', symmetry: 'd4' });
element.innerHTML = kolamSvg(kolam, 'currentColor', 1.6, 2);
```

### Grids

- `square`: every dot of `cols` × `rows`.
- `diamond`: only the dots of the diamond inside it, 1-3-5-3-1 for 5 × 5, 2-4-6-6-4-2 for 6 × 6.
- `staggered`: every second row is shifted by half a dot and has one dot fewer, 5-4-5-4-5 for 5 × 5. It has no `d4`, and `d2` needs an odd number of rows. With fewer than 2 columns or rows it is a plain grid.
- `frame`: only the outer `thickness` rings, leaving the middle open.
- `circle`, `cross`, `star` and `heart`: that shape cut out of `cols` × `rows`. They show best from 7 columns; a heart needs at least 5 × 4.
- `hexagon`: shifted rows that grow to `cols` dots and shrink again, 3-4-5-4-3 for 5 × 5. At most `2 × cols - 1` rows; an odd number keeps `d2`.
- `triangle`: shifted rows that grow to `cols` dots, 1-2-3-4-5 for 5 × 5. At most `cols` rows.

A heart or triangle has a top and a bottom, so its highest symmetry is `d1`.

### Patterns

`pattern` decides how the mirrors, which turn the line back, are laid out:

- `scatter`: anywhere the symmetry allows, then nudged towards fewer loops.
- `rings`: walls on squares round the centre, so the kolam nests like picture frames.
- `diamonds`: walls on diamonds round the centre.
- `lattice`: a small motif that repeats across the kolam.

`density` sets how close the walls stand, or how much of the motif is mirrors. Every grid, symmetry and pattern can be combined.

### Line styles

`line` changes how the design is drawn, never the design itself: `round`, `pointed` (turns come to a tip), `double` (two parallel lines) or `chalk` (a rough, powdery line made with an SVG filter; the elements paint it once and reuse it when animated, so it moves as smoothly as the others). Draw `kolam.strands` rather than `kolam.loops` to get the style: a double line has two strands per loop. Seamless (`wrap`) kolams draw `chalk` as `round`.

```ts
const kolam = generateKolam({ cols: 9, rows: 9, seed: 'Pongal', symmetry: 'd4', grid: 'diamond', line: 'double' });
kolamSvg(kolam, '#7a2e1f', 2.2, 2, { palette: ['#7a2e1f', '#2f6f5e'], fill: ['#f7d9a0', '#cfe3c8'] });
```

### One unbroken line

Many kolams are prized for being a single closed line. Every `Kolam` says whether it is one (`kolam.singleLine`), and the `singleLine` option makes sure of it:

```ts
const kolam = generateKolam({ cols: 7, rows: 7, seed: 'Meena & Arjun', symmetry: 'd4', singleLine: true });
kolam.loops.length; // always 1
kolam.symmetry;     // 'd2': what the result really has
```

A single line sometimes costs symmetry, because most fully symmetric (`d4`) kolams have several loops. The engine gives up as little as it can: first `d4` becomes `d2`, and only then are a few single mirrors flipped to join the last loops. For `d4` or `d2`, choose an odd number of columns or rows to keep the two-way symmetry; when both are even no such single line exists. Staggered grids lose most of their symmetry this way, except the very narrow ones. On very large grids the search is shorter and may give up symmetry sooner.

### Your own designs

A design code is a short text holding the exact design, mirror by mirror. Make one in the [playground](https://karthikeyan-2001.github.io/kolam-engine/) with **Edit mirrors**, or from any kolam:

```ts
import { kolamCode, kolamFromCode } from 'kolam-engine';

const code = kolamCode(kolam);      // like '7x7-…', '7x7d-…' for a diamond, '7x7s-…' staggered, '7x7f1-…' a frame; safe in URLs
const same = kolamFromCode(code);   // the same kolam, or null if the text is not a code
```

```html
<kolam-art mirrors="3x3-gA" draw="enter"></kolam-art>
```

## API

| Export | What it does |
|---|---|
| `generateKolam(options)` | Builds a `Kolam`: `width`, `height`, `dots`, `loops` (SVG path strings), `strands` (the paths to stroke for its `line` style), `lengths`, `mirrors`, `cols`, `rows`, `grid`, `thickness`, `line`, `rounded`, `spacing`, `singleLine`, `symmetry` |
| `kolamCode(kolam)` | The kolam's design code. Throws on a seamless (`wrap`) kolam |
| `kolamFromCode(code, { spacing, singleLine, line, rounded })` | The kolam for a code, or `null` when it is not valid. `singleLine` joins its loops into one |
| `kolamTile(seed, cols = 6, spacing = 22)` | A seamless background tile |
| `kolamStrip(n, seed, spacing = 14)` | A one-row chain for dividers |
| `kolamFrame(cols, rows, seed, options)` | A frame of dots with an open middle |
| `kolamSvg(kolam, stroke, strokeWidth, dotRadius, options)` | Self-contained SVG markup. `options`: `palette`, `fill`, `dotColor`, `background`, `padding` |
| `kolamSheet(kolam, { paper, guide, arrows, title })` | A page to print and trace, `'a4'` or `'letter'`: a dotted line with numbered starts and arrows, and a strip that builds the kolam up. `arrows: false` leaves a plain dotted line, `guide: false` only the dots |
| `kolamStrokes(kolam, { reach })` | How to draw it by hand: numbered strokes in order, each `{ loop, d, start, arrows }`, where a mark is `{ x, y, angle }`. A long loop is split about every `reach` dot spacings (default 20) |
| `kolamPlot(kolam, { width, dots })` | SVG for pen plotters and cutters: plain paths in millimetres, no filters or transforms |
| `kolamCells(kolam)` | The closed area round each pulli as `{ d, ring }`, for filling |
| `kolamNodes(kolam)`, `mirrorImages(kolam, key, symmetry)` | Where each mirror sits, and the mirrors that change with it: for building an editor |
| `describeKolam(kolam)` | One sentence saying what the kolam is, for a label |
| `strandWidth(kolam, weight)`, `chalkFilter(kolam)`, `chalkId(kolam)` | What you need to draw the line styles yourself |
| `hashSeed(seed)`, `prng(seed)` | The seeded hash and random generator |

| Option | Default | Meaning |
|---|---|---|
| `cols`, `rows` | required | Size of the dot grid |
| `seed` | required | String or number |
| `symmetry` | `'d2'` | `'d4'` (only when `cols` equals `rows`, else `d2`), `'d2'`, `'d1'` (left/right only), `'r4'` (quarter turns; `cols` equal to `rows`, else `r2`), `'r2'` (half turn) or `'none'` |
| `pattern` | `'scatter'` | `'scatter'`, `'rings'`, `'diamonds'` or `'lattice'`. Ignored with `wrap` |
| `grid` | `'square'` | Any of the [grids](#grids), such as `'diamond'`, `'heart'` or `'hexagon'`. Ignored with `wrap` |
| `thickness` | `1` | Rings of dots in a frame |
| `line` | `'round'` | `'round'`, `'pointed'`, `'double'` or `'chalk'` |
| `rounded` | `false` | Turn in true quarter circles, as a hand does |
| `singleLine` | `false` | Always end with one closed line (with `wrap`, one loop per tile) |
| `density` | `0.35` | Share of mirrors, 0 to 1. Low gives long weaving lines, high gives more rings |
| `wrap` | `false` | Tile seamlessly |
| `spacing` | `24` | Distance between dots in output units |
| `passes` | `4` (`0` when wrapping) | How hard to search for a single line |

## How different are they?

A seed picks one design out of those the grid and symmetry allow, so two seeds can draw the same kolam. Small, fully symmetric grids allow few. Measured over 10,000 seeds at the default density:

| Grid | Symmetry | Different designs | Two seeds match |
|---|---|---|---|
| 5×5 (the default) | `d4` | 21 | 1 in 5 |
| 7×7 | `d4` | 481 | 1 in 80 |
| 9×9 | `d4` | 5,220 | 1 in 2,700 |
| 11×11 | `d4` | 9,817 | 1 in 260,000 |
| 7×7 | `d2` | 8,887 | 1 in 41,000 |
| 9×9 | `d2` | 10,000 | none seen |
| 5×5 | `r4` | 141 | 1 in 85 |
| 7×7 | `r4` | 8,839 | 1 in 38,000 |
| 9×9 | `r4` | 10,000 | none seen |
| 5×5 | `none` | 10,000 | none seen |

To give each person or item its own kolam, use `symmetry="d2"` or `"r4"` with 9 or more columns, or `symmetry="none"`. It is still a picture, not an identifier: nothing guarantees that two never match.

## Versioning

This package follows semantic versioning, and what a seed draws is part of the API. Changing what a seed or a design code draws is a major version. New options that are off by default are a minor version. Snapshot tests in `test/` lock the output. The element's internal DOM is not part of this promise.

## Develop

```sh
npm install
npm run build
npm test
```

## License

Apache-2.0. See [LICENSE](LICENSE).
