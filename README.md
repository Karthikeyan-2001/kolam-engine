# kolam-engine

[Playground](https://karthikeyan-2001.github.io/kolam-engine/): change every setting, design your own kolam mirror by mirror, copy the tag, download the SVG.

A generator for **pulli (sikku) kolams**, the line drawings traced around a grid of dots on doorsteps across Tamil Nadu. It returns SVG path data. The core is pure TypeScript with no dependencies, no DOM and no clock: the same seed always gives the same kolam. A separate `<kolam-art>` element draws and animates it in the browser.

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
| `seed` | `""` | Any string. The same seed always draws the same kolam |
| `cols` | `5` | Dot grid columns |
| `rows` | same as `cols` | Dot grid rows |
| `grid` | `square` | `square`, or `diamond` for rows that grow to the middle and shrink again (1-3-5-3-1) |
| `symmetry` | `d4` | `d4`, `d2` or `none`. `d4` falls back to `d2` on a non-square grid |
| `density` | `0.35` | Share of mirrors, 0 to 1 |
| `single-line` | absent | Present: always one unbroken line (see [One unbroken line](#one-unbroken-line)) |
| `mirrors` | absent | A [design code](#your-own-designs). It decides the whole design, so `seed`, `cols`, `rows`, `grid`, `symmetry` and `density` are not used |
| `draw` | `none` | `none`, `enter`, `loop` or `cycle` (see below) |
| `no-dots` | absent | Present: hide the pullis |
| `weight` | `2.2` | Line width in kolam units (dots are 24 apart). Dot radius is `max(1.6, weight × 0.95)` |
| `progress` | `1` | Below 1, draws only that fraction of the main loop: an unfinished kolam |
| `delay` | `0` | Milliseconds before `enter` starts |
| `duration` | `2400` | Milliseconds for one trace in `enter` and `loop` |
| `period` | `14000` | Milliseconds for one cycling design, start to finish. Values below 100 act as 100 |
| `label` | absent | Non-empty: the element is `role="img"` with this `aria-label`. Absent or empty: `aria-hidden="true"` |

Bad values never throw. Text that is not a number, and unknown `grid`, `symmetry` or `draw` values, fall back to the default. A `mirrors` code that is not valid is ignored, and the seed draws instead. `cols`, `rows` and `density` are clamped by the core (`cols` and `rows` at least 1 and rounded down, `density` 0 to 1); the element clamps `progress` to 0 to 1 and `period` to at least 100. Other numbers (`weight`, `delay`, `duration`) are used as given.

### Drawing modes

- `none`: the finished kolam.
- `enter`: the pullis appear from the centre outwards, then each loop traces itself once.
- `loop`: the lines trace and erase forever. Made for loaders.
- `cycle`: a design draws, holds and un-draws. Every `period` the element asks the engine for the next design, with the density varied a little. Each element plays its own series, so two with the same seed do not stay in step. With `mirrors`, the same design repeats.

### Styling

| Hook | Default | What it sets |
|---|---|---|
| `--kolam` | `currentColor` | Line colour |
| `--kolam-dot` | `currentColor` | Pulli colour |
| `--kolam-stagger` | `160ms` | Delay between loops in `enter` |
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | Easing of the pulli animations |
| `::part(svg)` | | The `<svg>` itself, for transforms and your own animation |

```css
kolam-art { width: 240px; --kolam: #7a1f3d; --kolam-dot: #c8963e; }
kolam-art.spin::part(svg) { animation: turn 120s linear infinite; }
```

The host is `display: block`. The SVG fills its width and keeps the kolam's aspect ratio.

### Reduced motion

The element honours `prefers-reduced-motion: reduce` itself, because page CSS cannot reach into its shadow root. With reduced motion on, every animation is off, the finished kolam shows, and `cycle` stays on one design.

### Accessibility

A kolam is decorative by default and is hidden from assistive technology. Add `label` when it carries meaning.

## Use the core directly

```ts
import { generateKolam, kolamSvg } from 'kolam-engine';

const kolam = generateKolam({ cols: 7, rows: 7, seed: 'Meena & Arjun', symmetry: 'd4' });
element.innerHTML = kolamSvg(kolam, 'currentColor', 1.6, 2);
```

### Diamond grids

`grid: 'diamond'` keeps only the dots of the diamond inside `cols` × `rows`: 1-3-5-3-1 for 5 × 5, 2-4-6-6-4-2 for 6 × 6. It works with every symmetry and size.

### One unbroken line

Many kolams are prized for being a single closed line. Every `Kolam` says whether it is one (`kolam.singleLine`), and the `singleLine` option makes sure of it:

```ts
const kolam = generateKolam({ cols: 7, rows: 7, seed: 'Meena & Arjun', symmetry: 'd4', singleLine: true });
kolam.loops.length; // always 1
kolam.symmetry;     // 'd2': what the result really has
```

A single line sometimes costs symmetry, because most fully symmetric (`d4`) kolams have several loops. The engine gives up as little as it can: first `d4` becomes `d2`, and only then are a few single mirrors flipped to join the last loops. For `d4` or `d2`, choose an odd number of columns or rows to keep the two-way symmetry; when both are even no such single line exists. On very large grids the search is shorter and may give up symmetry sooner.

### Your own designs

A design code is a short text holding the exact design, mirror by mirror. Make one in the [playground](https://karthikeyan-2001.github.io/kolam-engine/) with **Edit mirrors**, or from any kolam:

```ts
import { kolamCode, kolamFromCode } from 'kolam-engine';

const code = kolamCode(kolam);      // like '7x7-…', or '7x7d-…' for a diamond; safe in URLs
const same = kolamFromCode(code);   // the same kolam, or null if the text is not a code
```

```html
<kolam-art mirrors="3x3-gA" draw="enter"></kolam-art>
```

## API

| Export | What it does |
|---|---|
| `generateKolam(options)` | Builds a `Kolam`: `width`, `height`, `dots`, `loops` (SVG path strings), `lengths`, `mirrors`, `cols`, `rows`, `grid`, `singleLine`, `symmetry` |
| `kolamCode(kolam)` | The kolam's design code. Throws on a seamless (`wrap`) kolam |
| `kolamFromCode(code, { spacing, singleLine })` | The kolam for a code, or `null` when it is not valid. `singleLine` joins its loops into one |
| `kolamTile(seed, cols = 6, spacing = 22)` | A seamless background tile |
| `kolamStrip(n, seed, spacing = 14)` | A one-row chain for dividers |
| `kolamSvg(kolam, stroke, strokeWidth, dotRadius)` | Self-contained SVG markup |
| `hashSeed(seed)`, `prng(seed)` | The seeded hash and random generator |

| Option | Default | Meaning |
|---|---|---|
| `cols`, `rows` | required | Size of the dot grid |
| `seed` | required | String or number |
| `symmetry` | `'d2'` | `'d4'` (square only, else `d2`), `'d2'` or `'none'` |
| `grid` | `'square'` | `'square'` or `'diamond'`. Ignored with `wrap` |
| `singleLine` | `false` | Always end with one closed line (with `wrap`, one loop per tile) |
| `density` | `0.35` | Share of mirrors, 0 to 1. Low gives long weaving lines, high gives more rings |
| `wrap` | `false` | Tile seamlessly |
| `spacing` | `24` | Distance between dots in output units |
| `passes` | `4` (`0` when wrapping) | How hard to search for a single line |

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
