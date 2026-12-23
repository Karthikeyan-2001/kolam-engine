# kolam-engine 1.0: the `<kolam-art>` element, playground and npm release

Date: 2026-12-14. Status: draft for approval.

## Why

Varisai is growing from a wedding app into a general event product (workshops, conferences, any event). The pulli kolam stays its visual signature for every event type, so the kolam engine is becoming a library worth using on its own.

Today the engine only does the maths. Drawing and animation live inside Varisai: the Angular `<app-kolam>` component (`web/src/app/shared/kolam/kolam.ts`) and about 60 lines of global CSS in `web/src/styles.css`. No other app can draw a kolam without copying both.

This release moves the drawing into the package as a framework-free web component, adds a public playground, and publishes the package to npm. Varisai then takes engine updates like any other dependency. It is the first of four planned improvement areas. The other three (new kolam forms, print outputs, ticket fingerprints) come in later releases and will show up in both Varisai and the playground through this element.

## Goals

- `<kolam-art>`: a dependency-free custom element that draws and animates a kolam exactly as `<app-kolam>` does today, including its four drawing modes.
- Varisai renders every kolam through the element, with no change to how its 39 uses look or behave.
- A playground on GitHub Pages: change every setting, see the kolam live, copy the tag, download the SVG.
- Published to npm as `kolam-engine` 1.0.0 under Apache-2.0, with snapshot tests that lock what each seed draws.

## Non-goals

- New kolam forms, print outputs or ticket fingerprints (later releases).
- Turning the divider and loader into elements. They stay small Angular compositions in Varisai, built on `<kolam-art>`.
- Other pattern traditions. The engine stays purely kolam.
- Moving Varisai's background texture (the `--kolam-tile` and `--kolam-band` masks written by `ThemeService`). It keeps calling `kolamTile`, `kolamStrip` and `kolamSvg` from the core.

## Anti-goals (failure even if it works)

- Any kolam in Varisai looks or moves differently after the switch, including the login-to-/w morph, the venue ring and the takeover ring.
- A seed draws a different kolam than it does today. Tickets and passes already carry seals.
- The element pulls in a runtime dependency, or the core entry stops being pure (no DOM, no clock, no randomness).
- The element shows unanimated or unstyled in an app that only added the tag.
- Reduced motion stops being honoured.

## Constraints

- The core entry (`kolam-engine`) stays exactly as it is: pure TypeScript, no DOM.
- The element uses only browser APIs: Custom Elements, Shadow DOM and `matchMedia`.
- Colours come from outside through `--kolam` and `--kolam-dot`, so Varisai's event themes keep working.
- No new UI libraries in Varisai (CLAUDE.md). The element is part of Varisai's own engine, not a UI kit.
- Varisai must keep building on Render from a clean checkout at every step.

## Approaches considered

1. **Plain custom element with its styles in its shadow root (chosen).** No dependencies, works with one tag in any framework or plain HTML. Costs about 200 hand-written lines (attribute handling, timer cleanup, batching redraws), and the inside can only be styled through the variables and parts it exposes.
2. **The same element written with Lit.** Shorter code, but adds the package's first runtime dependency (about 5 KB) and an upgrade path to track, for a small element where Lit saves the least.
3. **An element with no built-in styles plus a separate stylesheet.** Varisai's CSS would carry over almost unchanged, but any app that forgets the import gets a still or unstyled kolam. That's a poor first impression on the playground and npm page.

Chosen: approach 1, by the user, because it keeps "no dependencies" true and works on first paste.

## Design

### Package layout

One package with two entry points:

| Import | What it is |
|---|---|
| `kolam-engine` | The core, unchanged: `generateKolam`, `kolamTile`, `kolamStrip`, `kolamSvg`, `hashSeed`, `prng`, types |
| `kolam-engine/element` | The `KolamArt` class. Importing it registers `<kolam-art>` if the tag is not already defined |

- `package.json` `exports` gains `"./element"`. `sideEffects` becomes `["./dist/element.js"]`, so bundlers keep the registration while the core stays tree-shakeable.
- The element entry is only for browsers. Importing it where `customElements` does not exist (Node, server rendering) is a no-op, not a crash.
- Source: `src/index.ts` (core) and `src/element.ts` (element), compiled by `tsc`. The `lib` setting gains `DOM` for the element only; the core keeps no DOM types in its public API.

### `<kolam-art>`

Attributes, each also a property of the same name. Defaults match today's `<app-kolam>`, not the core's `generateKolam` defaults:

| Attribute | Default | Meaning |
|---|---|---|
| `seed` | `""` | Any string. Required in practice: an empty seed is still drawn, deterministically |
| `cols` | `5` | Dot grid columns |
| `rows` | same as `cols` | Dot grid rows |
| `symmetry` | `d4` | `d4`, `d2` or `none` (the core falls back from `d4` to `d2` on non-square grids) |
| `density` | `0.35` | Share of mirrors |
| `draw` | `none` | `none`, `enter`, `loop` or `cycle` (below) |
| `no-dots` | absent | Present: hide the pullis |
| `weight` | `2.2` | Line width in kolam units (dots are 24 apart). Dot radius is `max(1.6, weight × 0.95)` |
| `progress` | `1` | Below 1, draw only that fraction of the main loop (the "unfinished kolam") |
| `delay`, `duration`, `period` | `0`, `2400`, `14000` | Milliseconds. `period` is one cycling design's whole life |
| `label` | absent | Present: `role="img"` with this `aria-label`. Absent: `aria-hidden="true"` (decorative, as today) |

Drawing modes, as today:
- **`none`:** the finished kolam.
- **`enter`:** pullis land from the centre out, then each loop traces itself once.
- **`loop`:** the lines trace and erase forever (loaders).
- **`cycle`:** a design draws, holds and un-draws. A timer re-armed each `period` then asks the engine for the next design, using seed `<seed>~<per-instance random salt>~<n>` and a density swing picked from the same seven offsets as today, clamped to 0.15 to 0.6. The randomness lives in the element, never in the core.

Styling:
- The shadow root holds the SVG and all of today's kolam keyframes and rules (trace, dot-in, loop, cycle line and dot), so nothing is needed from the page.
- Inherited custom properties are the styling interface: `--kolam` (line colour, default `currentColor`), `--kolam-dot` (pulli colour, default `currentColor`), `--kolam-stagger` (delay between loops in `enter`, default 160 ms) and `--ease-out` (falls back to today's curve when the page doesn't set it).
- The host is `display: block`. The SVG fills its width and keeps the kolam's aspect ratio, with `overflow: visible` and the same 2-unit padding in its viewBox.
- The SVG is exposed as `part="svg"`, so pages can animate or transform it. Varisai's slow 120 s rotation becomes `.kolam-spin::part(svg)`.
- A `prefers-reduced-motion: reduce` rule inside the shadow root turns every animation off, and the base state is the finished kolam. In JS, reduced motion also stops `cycle` from swapping designs, as today. The page's own reduced-motion rules can't reach inside the shadow root, so the element must carry its own.

Behaviour:
- Generated kolams are cached across all instances in one shared map keyed on cols, rows, symmetry, density and seed, capped at 96 entries with the oldest dropped first (as today).
- Attribute changes are batched: any number of changes in one task cause one redraw, scheduled with a microtask.
- Each `cycle` design is rendered into a fresh `<g>`, so its CSS animations restart while the `<svg>` (and any rotation applied to it) carries on. This is today's fix for Angular reusing nodes.
- The cycle timer starts on connect and is cleared on disconnect. Moving the element in the page restarts it cleanly.
- Element tests run in Vitest with `happy-dom` (a dev dependency only): attributes and properties render the right kolam, several changes cause one redraw, the cycle timer advances and stops on disconnect, reduced motion shows one finished design, and `label` switches the accessibility attributes.

### Varisai

- `<app-kolam>` keeps its inputs and renders `<kolam-art>`, passing each input through as an attribute (`CUSTOM_ELEMENTS_SCHEMA` on the wrapper only). Its host keeps the `kolam` class, so classes and inline styles at the 39 call sites still apply. `<app-kolam-divider>` and `<app-kolam-loader>` stay as they are, built on `<app-kolam>`.
- `styles.css` keeps the colour rules (`.kolam`, `.kolam-on-primary`, `.kolam-ink`, the pass colours, the divider rules, `.kolam-hero` and the view transition) and the texture. The keyframes and the `.kolam-draw`, `.kolam-loop`, `.kolam-cycle`, `.kolam-line` and `.kolam-dot` rules move into the element. `.kolam-spin svg` becomes `.kolam-spin::part(svg)`.
- The `.kolam-line` stroke colour was `currentColor` with the host's `color: var(--kolam)`. The element draws lines in `var(--kolam, currentColor)`, so both setups give the same colour.
- The dependency moves from the vendored tarball to `"kolam-engine": "^1.0.0"` once 1.0.0 is on npm, and `vendor/` is deleted. Until then Varisai uses a vendored 1.0.0 tarball, so each step builds.
- The old `web/src/app/shared/kolam/kolam-engine.ts` and its spec stay, unused, as the user asked earlier.
- README and CLAUDE.md are updated: the element, the npm dependency and how to ship an engine change.

### Stability and versioning

- Golden snapshot tests in the engine repo record the full output (`loops`, `dots`, `width`, `height`, `lengths`) for a fixed set of inputs. The set covers every symmetry, wrap tiles, strips, `kolamSvg`, and the seeds and sizes Varisai uses (couple names, `booth-<id>`, ticket codes such as `M-014`, divider and loader sizes).
- The snapshots are generated from the engine as it is today, before any change, so 1.0.0 is proven to draw exactly what 0.1.0 drew.
- Rule, stated in the README: any change that alters a snapshot is a major version. New options that are off by default are minor versions.
- The element's DOM is not part of this promise; only what it draws for a seed is.

### Playground

- A small static site in `playground/`, built with Vite (a dev dependency only), deployed to GitHub Pages by a GitHub Action on every push to `main`.
- Controls for every attribute, plus line and pulli colour pickers and a background colour. A live `<kolam-art>` that updates as you change them.
- Shows the matching HTML tag to copy, and downloads the current kolam as an SVG file (through `kolamSvg`).
- Settings live in the URL, so a kolam can be shared as a link.
- A row of preset examples: medallion, cycling ring, divider chain, loader and background tile.
- Linked from both READMEs and the npm page.

### Release

- `LICENSE` (Apache-2.0) and `"license": "Apache-2.0"` in `package.json`.
- Version 1.0.0. `prepublishOnly` runs the build and the tests.
- The first `npm publish` is run by the user from their own npm login. After that, a GitHub Action publishes on each `v*` tag using npm trusted publishing (no stored token), which the user enables on npmjs.com.
- The user enables GitHub Pages ("GitHub Actions" as the source) in the repo settings.

## Decided by the user

- The engine stays purely kolam, the signature for every event type.
- Varisai takes updates through npm.
- The first release is the element and the playground. New forms, print outputs and ticket fingerprints follow.
- Published as unscoped `kolam-engine`, Apache-2.0.
- Output is versioned with snapshot tests, and redrawing existing seeds needs a major version.
- The playground is on GitHub Pages.
- Approach 1: a dependency-free element with its styles built in.

## Calls made by Claude (check these)

- Element attribute defaults match `<app-kolam>` (for example `symmetry="d4"`), not the core's own defaults.
- Pullis hidden with a `no-dots` attribute (HTML boolean attributes can't default to on).
- Decorative by default (`aria-hidden`), with `label` to make a kolam announce itself.
- Divider and loader stay Angular wrappers in Varisai for now.
- Varisai's slow spin moves to `::part(svg)`, rather than adding a `spin` attribute.
- Varisai uses a vendored 1.0.0 tarball until the user publishes, then switches to npm and deletes `vendor/`.
- Trusted publishing on tags, after a first manual publish.
- Element tests use `happy-dom`.
- Work happens on branches: `element` in the engine repo (so the Pages deploy on `main` never shows a half-built playground), and Varisai continues on the unmerged `kolam-engine-package` branch, so one pull request covers both the move and the element.
- Playground settings in the URL, and a presets row.

## Left to the builder

- Internal structure of `element.ts` and the playground's look, within the rules above.
- Exact snapshot file format and how many seeds go in the set.
- The playground's styling, kept simple and in the kolam look.

## Done when

- The engine repo has `src/element.ts`, the snapshot tests, `LICENSE`, the playground and both Actions. All tests pass, and the playground builds.
- Varisai uses `<kolam-art>` through `<app-kolam>`. Its web and server tests pass, it builds from a clean checkout, and the login, /w, splash, booth sheet, pass, takeover and venue screen look and move as before in the browser (checked in the preview, including with reduced motion on).
- Before the user publishes, Varisai runs on a vendored 1.0.0. After, it depends on `kolam-engine@^1.0.0` from npm and `vendor/` is gone.
