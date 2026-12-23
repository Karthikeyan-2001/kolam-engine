# kolam-engine 1.0 (`<kolam-art>`, playground, release) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move kolam drawing and animation out of Varisai into a dependency-free `<kolam-art>` element in the `kolam-engine` package, add a GitHub Pages playground, prepare the 1.0.0 npm release, and make Varisai render every kolam through the element.

**Architecture:** The package keeps its pure core entry (`kolam-engine`) and gains a browser-only entry (`kolam-engine/element`) that registers `<kolam-art>`, a custom element with its SVG and all kolam animation CSS in its shadow root. Varisai's `<app-kolam>` becomes a thin Angular wrapper that passes its inputs through as attributes. Golden snapshots, recorded before any change, lock what each seed draws.

**Tech Stack:** TypeScript (`tsc`, ES2022, `nodenext`), Vitest 5 with `happy-dom` 21 (dev only) for element tests, Vite 8 (dev only) for the playground, GitHub Actions (Pages deploy, npm trusted publishing). Varisai: Angular 22 standalone + signals.

**Spec:** `docs/superpowers/specs/2026-12-14-kolam-art-element-design.md` (kolam-engine repo). Read it with this plan.

## Global Constraints

- Core entry `src/index.ts` stays byte-for-byte as it is: pure TypeScript, no DOM, no clock, no randomness.
- No runtime dependencies in `kolam-engine`. `happy-dom` and `vite` are devDependencies only.
- Element defaults match `<app-kolam>`: `cols 5`, `rows = cols`, `symmetry d4`, `density 0.35`, `draw none`, dots shown, `weight 2.2`, `progress 1`, `delay 0`, `duration 2400`, `period 14000`.
- Dot radius `max(1.6, weight × 0.95)`; viewBox padding 2 units; cache 96 entries, oldest dropped first.
- Cycle seed `` `${seed}~${salt}~${n}` ``; density swing offsets `[-0.15, -0.1, -0.04, 0, 0.06, 0.14, 0.2]` picked by `hashSeed(cycleSeed) % 7`; result clamped to `[0.15, 0.6]`.
- Styling interface: `--kolam` (line, default `currentColor`), `--kolam-dot` (pulli, default `currentColor`), `--kolam-stagger` (default 160 ms), `--ease-out` (fallback `cubic-bezier(0.22, 1, 0.36, 1)`); SVG exposed as `part="svg"`.
- Any change that alters a snapshot is a major version. New opt-in options are minor.
- License Apache-2.0. Version 1.0.0. npm name `kolam-engine` (unscoped).
- Engine work on branch `element` (never commit to `main` until merge, so Pages never shows a half-built playground). Varisai work on the existing unmerged branch `kolam-engine-package`. Varisai's working tree has unrelated uncommitted changes (`server/src/env.ts`, `server/src/env.test.ts`, the `JWT_SECRET` README line, `.claude/`): always commit by explicit path, never `git add -A`.
- Commit messages carry no co-author or tool attribution lines.

## Review Focus

1. **Bad attribute values** (`cols="abc"`, `cols="0"`, `density="2"`, `draw="spin"`): the element falls back to the default (non-numbers, unknown modes) or clamps like the core (`cols ≥ 1`, density `0..1`) and still draws; it never throws.
2. **Properties set before the element is defined** (a framework sets `el.seed = 'x'` before `kolam-engine/element` loads): after upgrade the element uses that value, not the default.
3. **Switching mode away from `cycle`** (`draw` changed to `none`, or the element removed): the cycle timer is cleared; no further generations happen.
4. **Two cycling elements with the same seed**: each plays its own series (per-instance salt), but both start from valid designs.
5. **Importing `kolam-engine/element` in Node** (no `customElements`, no `HTMLElement`): the import succeeds and does nothing.

---

### Task 1: Lock today's output with golden snapshots

**Files:**
- Create: `test/snapshots.test.ts`, `test/__snapshots__/snapshots.test.ts.snap` (generated)

**Interfaces:**
- Consumes: `generateKolam`, `kolamTile`, `kolamStrip`, `kolamSvg` from `src/index.ts` (unchanged).
- Produces: committed snapshots that every later task must keep passing.

- [ ] **Step 1: Create branch `element` from `main` in the engine repo.** Run: `git switch -c element`.
- [ ] **Step 2: Write `test/snapshots.test.ts`.** One `it` per case, each `expect({ width, height, dots, loops, lengths }).toMatchSnapshot()` (drop `mirrors`, a Map). Cases:
  - `generateKolam` for `symmetry` `d4` (7×7, seed `'Meena & Arjun'`), `d2` (6×3, `'wide'`), `none` (7×7, `'x'`), density `0.12` and `0.6` (5×5, `'density'`).
  - Varisai's seeds and sizes, all with Varisai defaults (`symmetry d4`, `density 0.35`): couple names `'Akash & Sridevi'` at cols 5, 6, 7, 13; `'booth-7'` at 4 and 7; `'line-7'` at 3; ticket code `'M-014'` at 9; `'family-pass'` at 7; loader `'loading'` at 3; divider `'varisai'` 7×1 `d2` density 0.12.
  - `kolamTile('varisai', 6, 22)`, `kolamStrip(9, 'divider')`, and `kolamSvg(generateKolam({cols: 3, rows: 3, seed: 'svg'}), '#123456', 2, 1.5)` as a string snapshot.
- [ ] **Step 3: Run `npm test`.** Expected: all tests pass, `test/__snapshots__/snapshots.test.ts.snap` written. Run again: passes with no writes.
- [ ] **Step 4: Commit.** `git add test/snapshots.test.ts test/__snapshots__ && git commit -m "test: golden snapshots of 0.1.0 output"`

### Task 2: `<kolam-art>` renders a still kolam

**Files:**
- Create: `src/element.ts`, `test/element.test.ts`
- Modify: `package.json`, `tsconfig.json`

**Interfaces:**
- Consumes: `generateKolam`, `hashSeed`, `Kolam`, `KolamSymmetry` from `./index.js`.
- Produces (exported from `src/element.ts`):
  - `type KolamDraw = 'none' | 'enter' | 'loop' | 'cycle'`
  - `class KolamArt extends HTMLElement` with `static observedAttributes = ['seed','cols','rows','symmetry','density','draw','no-dots','weight','progress','delay','duration','period','label']` and reflecting properties `seed: string`, `cols: number`, `rows: number | null`, `symmetry: KolamSymmetry`, `density: number`, `draw: KolamDraw`, `noDots: boolean`, `weight: number`, `progress: number`, `delay: number`, `duration: number`, `period: number`, `label: string | null`.
  - Registers `customElements.define('kolam-art', KolamArt)` only when `customElements` exists and the tag is undefined.
  - Shadow DOM: `<style>` then `<svg part="svg" viewBox=… focusable="false">` containing one `<g>` per design with `path.kolam-line[pathLength="1"][d][stroke-width]` (style `--j: index`) and `circle.kolam-dot[cx][cy][r]` (style `--o: order`).

- [ ] **Step 1: Wire the package.** `package.json`: `exports["./element"] = { "types": "./dist/element.d.ts", "default": "./dist/element.js" }`, `"sideEffects": ["./dist/element.js"]`, devDependency `"happy-dom": "^21.0.4"`. `tsconfig.json`: `"lib": ["ES2022", "DOM"]`. Run `npm install`.
- [ ] **Step 2: Write failing tests in `test/element.test.ts`** (first line `// @vitest-environment happy-dom`; import `'../src/element'`; helper `mount(html)` appends to `document.body` and awaits a microtask):
  - `renders the same kolam as generateKolam with app-kolam defaults`: `<kolam-art seed="M-014">` has `paths.map(p => p.getAttribute('d'))` equal to `generateKolam({cols:5, rows:5, seed:'M-014', symmetry:'d4', density:0.35}).loops`, 25 `circle.kolam-dot`, viewBox `"-2 -2 124 124"`.
  - `rows defaults to cols, and attributes map to options`: `cols="6" rows="2" symmetry="d2" density="0.12"` gives the loops of `generateKolam({cols:6, rows:2, seed, symmetry:'d2', density:0.12})`.
  - `weight sets stroke width and dot radius`: `weight="3"` → paths `stroke-width="3"`, circles `r="2.85"`; `weight="1"` → `r="1.6"`.
  - `no-dots hides the pullis`: zero circles.
  - `progress below 1 draws only the main loop`: `progress="0.3"` → one path, its `style.strokeDasharray` is `"0.3 1"`.
  - `batches changes into one redraw`: watch the shadow `<svg>` with a `MutationObserver` (`childList`), set `seed`, `cols` and `weight` in one synchronous block, await a microtask; exactly one `<g>` was added, and its paths match the final options.
  - `properties reflect attributes`: `el.cols = 7` sets `cols="7"`; `el.noDots = true` sets `no-dots=""`; reading `el.symmetry` on a fresh element gives `'d4'`.
  - `is decorative unless labelled`: no `label` → host `aria-hidden="true"`, no `role`; `label="Wedding kolam"` → `role="img"`, `aria-label="Wedding kolam"`, no `aria-hidden`.
  - Review Focus 1, `bad attribute values fall back`: `cols="abc"` draws 5×5; `cols="0"` draws 1×1; `density="2"` draws like `density 1`; `draw="spin"` behaves as `none`; nothing throws.
  - Review Focus 2, `keeps properties set before definition`: in a second test file `test/element-upgrade.test.ts` (happy-dom), create `document.createElement('kolam-art')`, set `el.seed = 'early'`, append, then `await import('../src/element')`; its paths match seed `'early'`.
  - Review Focus 5, in `test/element-node.test.ts` (default node environment): `await import('../src/element')` resolves without throwing.
- [ ] **Step 3: Run `npx vitest run test/element`.** Expected: FAIL (module has no element).
- [ ] **Step 4: Implement `src/element.ts`.** Guard the class definition with `typeof HTMLElement !== 'undefined'` (export a stub or `undefined`-safe class reference for Node) so Review Focus 5 holds. Parse numbers with `Number()` and fall back to the default when not finite; let the core clamp `cols`, `rows` and `density`. Module-level `Map` cache keyed `` `${cols}x${rows}|${symmetry}|${density}|${seed}` ``, capped at 96. Redraw on a `queueMicrotask` guarded by a pending flag. For Review Focus 2, in `connectedCallback` re-apply any own instance property that shadows an accessor (the standard "lazy property" upgrade pattern). The `<style>` for this task only needs the static rules: `:host{display:block}`, `svg{display:block;width:100%;height:auto;overflow:visible}`, `.kolam-line{fill:none;stroke:var(--kolam,currentColor);stroke-linecap:round;stroke-linejoin:round}`, `.kolam-dot{fill:var(--kolam-dot,currentColor)}`.
- [ ] **Step 5: Run `npm test`.** Expected: all element tests and the Task 1 snapshots pass.
- [ ] **Step 6: Run `npm run build`.** Expected: `dist/element.js` and `dist/element.d.ts` exist; `dist/index.d.ts` mentions no DOM types (`grep -c "HTMLElement" dist/index.d.ts` prints 0).
- [ ] **Step 7: Commit.** `git add package.json package-lock.json tsconfig.json src/element.ts test/element*.test.ts && git commit -m "element: <kolam-art> draws a still kolam"`

### Task 3: Drawing modes, reduced motion and the cycle timer

**Files:**
- Modify: `src/element.ts`, `test/element.test.ts`

**Interfaces:**
- Consumes: `KolamArt` from Task 2.
- Produces: host classes `kolam-draw` / `kolam-loop` / `kolam-cycle` for `enter` / `loop` / `cycle` inside the shadow root's styles (applied to the `<svg>` or a wrapper, builder's choice); CSS variables `--kolam-delay`, `--kolam-dur`, `--kolam-period` set from `delay`, `duration`, `period` in ms.

- [ ] **Step 1: Write failing tests** (use `vi.useFakeTimers()` where timing matters; stub reduced motion with `vi.stubGlobal('matchMedia', q => ({ matches: q.includes('reduce'), media: q, addEventListener(){}, removeEventListener(){} }))`):
  - `shadow styles carry the animations`: the shadow `<style>` text contains `@keyframes kolam-trace`, `kolam-dot-in`, `kolam-loop`, `kolam-cycle-line`, `kolam-cycle-dot`, and `prefers-reduced-motion`.
  - `enter and loop set the mode and timings`: `draw="enter" delay="200" duration="1500"` → mode class `kolam-draw` present, `--kolam-delay: 200ms`, `--kolam-dur: 1500ms`.
  - `cycle swaps in the next design each period`: `draw="cycle" period="1000" seed="ring" cols="7"` → after `vi.advanceTimersByTime(1000)` and a microtask the `<g>` is a new element and its paths differ from the first design's; after another 1000 ms, a third distinct design.
  - `cycle designs follow the salted seed and density swing`: the second design's loops equal `generateKolam` for seed `` `ring~${salt}~1` `` with the swung, clamped density, where `salt` is read from the element (expose it as a read-only `cycleSalt` property for tests).
  - Review Focus 3, `leaving cycle stops the timer`: switch `draw` to `none` → advancing 5000 ms leaves the `<g>` unchanged; same after `el.remove()` (and `vi.getTimerCount()` is 0).
  - Review Focus 4, `two cycling elements play different series`: same seed, different `cycleSalt`, both first designs non-empty.
  - `reduced motion shows one finished design`: with the stub, `draw="cycle"` draws seed `ring` exactly (no salt) and advancing 5000 ms changes nothing.
- [ ] **Step 2: Run `npx vitest run test/element.test.ts`.** Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Copy the keyframes and the `.kolam-draw`, `.kolam-loop`, `.kolam-cycle`, `.kolam-line`, `.kolam-dot` animation rules from Varisai's `web/src/styles.css` (the "Kolam drawing" block and the "Cycling kolams" block) into the shadow `<style>`, unchanged except `var(--ease-out)` becomes `var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1))`. Add `@media (prefers-reduced-motion: reduce){ *{animation:none !important} }`. `salt = Math.random().toString(36).slice(2, 10)` per instance. Arm `setTimeout(period)` on connect and after each generation while `draw === 'cycle'` and reduced motion is off; clear it on disconnect and on any mode change.
- [ ] **Step 4: Run `npm test`.** Expected: all pass, snapshots unchanged.
- [ ] **Step 5: Commit.** `git add src/element.ts test/element.test.ts && git commit -m "element: enter, loop and cycle modes with reduced motion"`

### Task 4: Release files (license, README, version, publish workflow)

**Files:**
- Create: `LICENSE`, `.github/workflows/publish.yml`
- Modify: `package.json`, `README.md`

- [ ] **Step 1: Add `LICENSE`** with the full Apache License 2.0 text, copyright line `Copyright 2026 Karthikeyan-2001`. `package.json`: `"version": "1.0.0"`, `"license": "Apache-2.0"`, `"files": ["dist", "src", "LICENSE"]`, `"prepublishOnly": "npm run build && npm test"`, and `"homepage": "https://karthikeyan-2001.github.io/kolam-engine/"`.
- [ ] **Step 2: Write `.github/workflows/publish.yml`.** Trigger `push: tags: ['v*']`; `permissions: { contents: read, id-token: write }`; steps: checkout, `actions/setup-node` (Node 24, `registry-url: https://registry.npmjs.org`), `npm ci`, `npm publish` (trusted publishing, no token).
- [ ] **Step 3: Update `README.md`.** Add: the element section (import `kolam-engine/element`, attribute table copied from the spec, the four modes, the CSS variables and `::part(svg)`, reduced motion, `label`); the playground link; the versioning rule ("changing what a seed draws is a major version"); the license. Replace the "Until the package is on npm" section with plain `npm install kolam-engine`.
- [ ] **Step 4: Verify the package contents.** Run: `npm pack --dry-run`. Expected: lists `LICENSE`, `README.md`, `package.json`, `dist/index.*`, `dist/element.*`, `src/index.ts`, `src/element.ts`; no `test/`, `playground/` or `docs/`.
- [ ] **Step 5: Commit.** `git add LICENSE .github/workflows/publish.yml package.json package-lock.json README.md && git commit -m "release: 1.0.0, Apache-2.0, publish on tags"`

### Task 5: Playground on GitHub Pages

**Files:**
- Create: `playground/index.html`, `playground/main.ts`, `playground/state.ts`, `playground/style.css`, `playground/vite.config.ts`, `test/playground-state.test.ts`, `.github/workflows/pages.yml`
- Modify: `package.json`, `.gitignore`

**Interfaces:**
- Consumes: `KolamArt` (import `'../src/element'`), `kolamSvg`, `kolamTile`, `generateKolam` from `'../src/index'`.
- Produces (`playground/state.ts`, pure, no DOM):
  - `interface PlaygroundState { seed: string; cols: number; rows: number | null; symmetry: KolamSymmetry; density: number; draw: KolamDraw; noDots: boolean; weight: number; progress: number; delay: number; duration: number; period: number; line: string; dot: string; bg: string }`
  - `const DEFAULT_STATE: PlaygroundState` (element defaults, seed `'kolam'`, line `#7a2e1f`, dot `#c8901a`, bg `#fbf6ec`)
  - `stateFromQuery(query: string): PlaygroundState`, `queryFromState(s: PlaygroundState): string` (omits values equal to the default), `tagFor(s: PlaygroundState): string` (the `<kolam-art …>` tag, attributes only where they differ from the element's defaults, colours as an inline `style` with `--kolam` / `--kolam-dot`).
  - `const PRESETS: Record<'medallion' | 'ring' | 'divider' | 'loader' | 'tile', Partial<PlaygroundState>>`: medallion `cols 7, draw enter`; ring `cols 13, draw cycle`; divider `cols 7, rows 1, symmetry d2, density 0.12, weight 2.6`; loader `cols 3, draw loop, weight 3, duration 2600`; tile rendered as a background (`kolamTile(seed)` through `kolamSvg` as a CSS mask), not an element.

- [ ] **Step 1: Write failing tests in `test/playground-state.test.ts`:**
  - `round-trips through the URL`: `stateFromQuery(queryFromState(s))` deep-equals `s` for a state with every field changed.
  - `default state has an empty query`: `queryFromState(DEFAULT_STATE) === ''`.
  - `ignores bad query values`: `stateFromQuery('cols=abc&draw=spin&density=x')` equals `DEFAULT_STATE`.
  - `tag shows only non-default attributes`: `tagFor({...DEFAULT_STATE, seed: 'M-014', cols: 9, noDots: true})` contains `seed="M-014"`, `cols="9"`, `no-dots` and no `symmetry=`; it escapes `"` and `<` in the seed.
- [ ] **Step 2: Run `npx vitest run test/playground-state.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement `playground/state.ts`.**
- [ ] **Step 4: Build the page.** `index.html` + `main.ts`: a control for every state field (number inputs, selects, checkbox, colour inputs), a large live `<kolam-art>`, the preset row, the copyable tag (`tagFor`) with a Copy button, a Download SVG button (`kolamSvg(generateKolam(...), line, 1.6 scaled by weight, dot radius or 0)` saved as `kolam-<seed>.svg`), and `history.replaceState` with `queryFromState` on every change. Links to GitHub and npm. `vite.config.ts`: `root: 'playground'`, `base: '/kolam-engine/'`, `build.outDir: '../site'`. `package.json` scripts: `"playground": "vite --config playground/vite.config.ts"`, `"playground:build": "vite build --config playground/vite.config.ts"`; devDependency `"vite": "^8.4.3"`. `.gitignore`: add `site/`.
- [ ] **Step 5: Write `.github/workflows/pages.yml`.** Trigger `push: branches: [main]` and `workflow_dispatch`; `permissions: { contents: read, pages: write, id-token: write }`; build job: checkout, setup-node 24, `npm ci`, `npm test`, `npm run playground:build`, `actions/upload-pages-artifact` with `path: site`; deploy job: `actions/deploy-pages`.
- [ ] **Step 6: Verify.** Run `npm test` (all pass) and `npm run playground:build` (writes `site/index.html`). Then open the dev server (`npm run playground`) in the browser preview: change seed, cols, draw mode and colours and see the kolam update; click each preset; reload and confirm the URL restores the settings; confirm the downloaded SVG opens.
- [ ] **Step 7: Commit.** `git add playground test/playground-state.test.ts .github/workflows/pages.yml package.json package-lock.json .gitignore && git commit -m "playground: live kolam-art editor for GitHub Pages"`

### Task 6: Varisai renders kolams through `<kolam-art>`

**Files (Varisai repo, branch `kolam-engine-package`):**
- Modify: `web/src/app/shared/kolam/kolam.ts`, `web/src/styles.css`, `web/package.json`, `package-lock.json`, `README.md` (kolam paragraph only), `CLAUDE.md` (kolam bullet; the file is gitignored, edit only)
- Replace: `vendor/kolam-engine-0.1.0.tgz` → `vendor/kolam-engine-1.0.0.tgz`

**Interfaces:**
- Consumes: `kolam-engine/element` (side-effect import) and its attributes.
- Produces: `<app-kolam>`, `<app-kolam-divider>`, `<app-kolam-loader>` with unchanged selectors and inputs.
- Leave `web/src/app/shared/kolam/kolam-engine.ts` and its spec in place (the user asked to retain them).

- [ ] **Step 1: Pack and install 1.0.0.** In the engine repo: `npm pack --pack-destination ../varisai/vendor`. In Varisai: `npm install ./vendor/kolam-engine-1.0.0.tgz -w web`, then `git rm vendor/kolam-engine-0.1.0.tgz`.
- [ ] **Step 2: Rewrite `Kolam` in `kolam.ts` as a wrapper.** Keep every input and the host bindings `class: 'kolam'` and `aria-hidden`; drop the cache, cycle timer, salt and computed shape (now in the element). `schemas: [CUSTOM_ELEMENTS_SCHEMA]`; `import 'kolam-engine/element'`. Template: one `<kolam-art>` with `[attr.seed]`, `[attr.cols]`, `[attr.rows]="rows() ?? null"`, `[attr.symmetry]`, `[attr.density]`, `[attr.draw]`, `[attr.no-dots]="dots() ? null : ''"`, `[attr.weight]`, `[attr.progress]`, `[attr.delay]`, `[attr.duration]`, `[attr.period]`. `KolamDivider` and `KolamLoader` stay unchanged.
- [ ] **Step 3: Move the CSS out of `styles.css`.** Delete `.kolam svg`, `.kolam-line`, `.kolam-dot` (components layer), the `@keyframes kolam-trace`, `kolam-dot-in`, `kolam-loop`, `kolam-cycle-line`, `kolam-cycle-dot` blocks and the `.kolam-draw …`, `.kolam-loop …`, `.kolam-cycle …` rules. Keep `@keyframes kolam-spin` and change `.kolam-spin svg` to `.kolam-spin::part(svg)`. Keep `.kolam`, `.kolam-on-primary`, `.kolam-ink`, the pass, divider, hero, venue and texture rules.
- [ ] **Step 4: Run tests and the build.** `npm test -w web` (10 pass), `npm test` (server; 176 pass on this branch, 179 with the uncommitted env test present locally), `npm run build` (completes with no errors).
- [ ] **Step 5: Check in the browser.** `preview_start` `varisai`. On login, /w, the splash, a booth sheet, the family pass claim, the takeover and the venue screen (`/admin/venue`): kolams draw, animate and are coloured as before; the venue ring and takeover ring cycle to a new design after one period and spin; the login → /w morph still runs. Reduced motion can't be emulated in the preview, so it rests on Task 3's tests; in the browser only confirm (with `javascript_tool`) that a `kolam-art` shadow `<style>` contains `prefers-reduced-motion`. Screenshot login and the venue screen for the user.
- [ ] **Step 6: Update docs.** `README.md` kolam paragraph: kolams are drawn by `<kolam-art>` from `kolam-engine` (link the playground). `CLAUDE.md` kolam bullet: drawing and animation live in `kolam-engine/element`; `kolam.ts` only wraps it; spin via `::part(svg)`; animation CSS is no longer in `styles.css`.
- [ ] **Step 7: Commit by path.** `git add web/src/app/shared/kolam/kolam.ts web/src/styles.css web/package.json package-lock.json vendor`. Stage only the README's kolam hunk, leaving the `JWT_SECRET` line: write `git diff -U0 README.md` to a scratch file, keep only the hunk under "Design: pulli kolam", `git apply --cached --unidiff-zero <file>` (interactive `git add -p` is not available). Check `git diff --cached --stat`, then `git commit -m "kolam: draw through the <kolam-art> element from kolam-engine 1.0.0"`.

### Task 7: Hand-off and switch to npm (after the user publishes)

**Files:** engine repo (merge), Varisai `web/package.json`, `package-lock.json`, `vendor/` (delete), `README.md`, `CLAUDE.md`.

- [ ] **Step 1: Ask the user** to push the engine `element` branch and Varisai branch, merge `element` into `main` (this triggers the Pages deploy), enable GitHub Pages with "GitHub Actions" as the source, run the first `npm publish` from their own npm login, then enable trusted publishing for `publish.yml` on npmjs.com. Pushing and merging need their yes; publishing is theirs to run.
- [ ] **Step 2: Once `npm view kolam-engine version` prints `1.0.0`,** in Varisai: `npm uninstall kolam-engine -w web && npm install kolam-engine@^1.0.0 -w web`, `git rm -r vendor`, update the README and CLAUDE.md lines about `vendor/` to "installed from npm".
- [ ] **Step 3: Verify from a clean checkout.** In a temporary worktree of the branch: `npm ci --include=dev && npm run build && npm test -w web && npm test`. Expected: build completes, all tests pass.
- [ ] **Step 4: Commit by path.** `git add web/package.json package-lock.json vendor README.md && git commit -m "kolam: depend on kolam-engine from npm"`
