# kolam-engine

A generator for **pulli (sikku) kolams**, the line drawings traced around a grid of dots on doorsteps across Tamil Nadu. It returns SVG path data. It is pure TypeScript with no dependencies, no DOM and no clock: the same seed always gives the same kolam.

It uses Gerdes' mirror-curve model. The line runs diagonally between the dots (pullis), mirrors between neighbouring dots bend it back, and a symmetric search merges the loops towards a single line.

## Install

```sh
npm install kolam-engine
```

Until the package is on npm, pack it from a clone and install the tarball. (Installing straight from the GitHub URL does not work: npm blocks the build step, so no `dist/` is produced.)

```sh
git clone https://github.com/Karthikeyan-2001/kolam-engine.git
cd kolam-engine
npm install
npm pack
cd ../your-app
npm install ../kolam-engine/kolam-engine-0.1.0.tgz
```

## Use

```ts
import { generateKolam, kolamSvg } from 'kolam-engine';

const kolam = generateKolam({ cols: 7, rows: 7, seed: 'Meena & Arjun', symmetry: 'd4' });
element.innerHTML = kolamSvg(kolam, 'currentColor', 1.6, 2);
```

## API

| Export | What it does |
|---|---|
| `generateKolam(options)` | Builds a `Kolam`: `width`, `height`, `dots`, `loops` (SVG path strings), `lengths`, `mirrors` |
| `kolamTile(seed, cols = 6, spacing = 22)` | A seamless background tile |
| `kolamStrip(n, seed, spacing = 14)` | A one-row chain for dividers |
| `kolamSvg(kolam, stroke, strokeWidth, dotRadius)` | Self-contained SVG markup |
| `hashSeed(seed)`, `prng(seed)` | The seeded hash and random generator |

| Option | Default | Meaning |
|---|---|---|
| `cols`, `rows` | required | Size of the dot grid |
| `seed` | required | String or number |
| `symmetry` | `'d2'` | `'d4'` (square only, else `d2`), `'d2'` or `'none'` |
| `density` | `0.35` | Share of mirrors, 0 to 1. Low gives long weaving lines, high gives more rings |
| `wrap` | `false` | Tile seamlessly |
| `spacing` | `24` | Distance between dots in output units |
| `passes` | `4` (`0` when wrapping) | How hard to search for a single line |

## Develop

```sh
npm install
npm run build
npm test
```
