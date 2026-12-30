/**
 * `<kolam-art>`: a dependency-free custom element that draws a seeded kolam.
 * Browser-only entry (`kolam-engine/element`); the pure core stays in `kolam-engine`.
 *
 * Importing this module in an environment without a DOM (Node) is safe and does
 * nothing: the class below extends an empty stand-in and nothing is registered.
 * In such an environment `KolamArt` must not be instantiated.
 */
import { describeKolam, generateKolam, hashSeed, kolamFromCode, type Kolam, type KolamGrid, type KolamLine, type KolamOptions, type KolamPattern, type KolamSymmetry } from './index.js';
import { bakeChalk } from './chalk.js';
import { drawByHand } from './hand.js';
import { Base, GRIDS, LINES, PATTERNS, SYMMETRIES, colours, makeShadow, num, oneOf, paint, upgradeProperties } from './paint.js';

export type KolamDraw = 'none' | 'enter' | 'hand' | 'loop' | 'cycle';

/** The attributes of `<kolam-art>`, for typed templates (see `kolam-engine/react`, `/vue` and `/svelte`). */
export interface KolamArtAttributes {
  seed?: string | number;
  cols?: number | string;
  rows?: number | string;
  grid?: KolamGrid;
  thickness?: number | string;
  symmetry?: KolamSymmetry;
  pattern?: KolamPattern;
  density?: number | string;
  'single-line'?: boolean | '';
  mirrors?: string;
  line?: KolamLine;
  rounded?: boolean | '';
  palette?: string;
  fill?: string;
  draw?: KolamDraw;
  'no-dots'?: boolean | '';
  weight?: number | string;
  progress?: number | string;
  delay?: number | string;
  duration?: number | string;
  period?: number | string;
  label?: string;
}

const DEFAULTS = {
  cols: 5, grid: 'square' as KolamGrid, symmetry: 'd4' as KolamSymmetry, density: 0.35, draw: 'none' as KolamDraw,
  weight: 2.2, progress: 1, delay: 0, duration: 2400, handDuration: 9000, period: 14000,
};
const DRAWS: readonly KolamDraw[] = ['none', 'enter', 'hand', 'loop', 'cycle'];
const ATTRS = [
  'seed', 'cols', 'rows', 'symmetry', 'density', 'draw', 'no-dots', 'weight', 'progress', 'delay', 'duration', 'period', 'label',
  'grid', 'thickness', 'single-line', 'mirrors', 'line', 'palette', 'fill', 'pattern', 'rounded',
];
/** Property names: the attributes in camelCase. */
const PROPS = ATTRS.map((a) => a.replace(/-(\w)/g, (_, c: string) => c.toUpperCase()));

const DENSITY_SWING = [-0.15, -0.1, -0.04, 0, 0.06, 0.14, 0.2];

const CACHE_MAX = 96;
const cache = new Map<string, Kolam>();
function cached<T extends Kolam | null>(key: string, make: () => T): Kolam | T {
  const hit = cache.get(key);
  if (hit) return hit;
  const made = make();
  if (!made) return made;
  // A 1x1 grid has nowhere to weave: draw the dot alone, without the ring round it.
  const k: Kolam = made.cols === 1 && made.rows === 1 ? { ...made, loops: [], strands: [], lengths: [] } : made;
  cache.set(key, k);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
  return k;
}

function design(o: KolamOptions): Kolam {
  return cached(`${o.cols}x${o.rows}|${o.grid}|${o.thickness}|${o.symmetry}|${o.pattern}|${o.density}|${o.singleLine}|${o.line}|${o.rounded}|${o.seed}`, () => generateKolam(o));
}

/** The design a `mirrors` code spells out, or null when there is none or it is not valid. */
function coded(code: string | null, singleLine: boolean, line: KolamLine, rounded: boolean): Kolam | null {
  return code ? cached(`code|${singleLine}|${line}|${rounded}|${code}`, () => kolamFromCode(code, { singleLine, line, rounded })) : null;
}

export class KolamArt extends Base {
  static observedAttributes = ATTRS;

  #svg: SVGSVGElement | null = null;
  #pending = false;
  #gen = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #salt = Math.random().toString(36).slice(2, 10);
  #ownRole = false;
  #ownLabel = false;
  #mq: MediaQueryList | null = null;
  #described = '';
  #stopHand: (() => void) | null = null;
  readonly #onMotion = (): void => { this.#arm(); this.#schedule(); };

  /** Per-instance random salt behind this element's cycle series (read-only; for tests). */
  get cycleSalt(): string { return this.#salt; }

  get seed(): string { return this.getAttribute('seed') ?? ''; }
  set seed(v: string) { this.setAttribute('seed', String(v)); }

  get cols(): number { return num(this.getAttribute('cols'), DEFAULTS.cols); }
  set cols(v: number) { this.setAttribute('cols', String(v)); }

  get rows(): number | null {
    const v = this.getAttribute('rows');
    if (v === null || v.trim() === '' || !Number.isFinite(Number(v))) return null;
    return Number(v);
  }
  set rows(v: number | null) { if (v === null || v === undefined) this.removeAttribute('rows'); else this.setAttribute('rows', String(v)); }

  get symmetry(): KolamSymmetry { return oneOf(this.getAttribute('symmetry'), SYMMETRIES, DEFAULTS.symmetry); }
  set symmetry(v: KolamSymmetry) { this.setAttribute('symmetry', v); }

  get grid(): KolamGrid { return oneOf(this.getAttribute('grid'), GRIDS, DEFAULTS.grid); }
  set grid(v: KolamGrid) { this.setAttribute('grid', v); }

  /** How the mirrors are laid out. */
  get pattern(): KolamPattern { return oneOf(this.getAttribute('pattern'), PATTERNS, 'scatter'); }
  set pattern(v: KolamPattern) { this.setAttribute('pattern', v); }

  /** Rings of dots in a `frame` grid. */
  get thickness(): number { return num(this.getAttribute('thickness'), 1); }
  set thickness(v: number) { this.setAttribute('thickness', String(v)); }

  get line(): KolamLine { return oneOf(this.getAttribute('line'), LINES, 'round'); }
  set line(v: KolamLine) { this.setAttribute('line', v); }

  /** Turn in true quarter circles, as a hand does. */
  get rounded(): boolean { return this.hasAttribute('rounded'); }
  set rounded(v: boolean) { this.toggleAttribute('rounded', !!v); }

  /** Line colours, one per loop in turn. */
  get palette(): string | null { return this.getAttribute('palette'); }
  set palette(v: string | null) { this.#text('palette', v); }

  /** Colours for the areas round the pullis, one per ring from the centre in turn. */
  get fill(): string | null { return this.getAttribute('fill'); }
  set fill(v: string | null) { this.#text('fill', v); }

  get singleLine(): boolean { return this.hasAttribute('single-line'); }
  set singleLine(v: boolean) { this.toggleAttribute('single-line', !!v); }

  /** A `kolamCode`. When valid it decides the whole design, and seed, cols, rows, grid, symmetry, pattern and density are not used. */
  get mirrors(): string | null { return this.getAttribute('mirrors'); }
  set mirrors(v: string | null) { this.#text('mirrors', v); }

  get density(): number { return num(this.getAttribute('density'), DEFAULTS.density); }
  set density(v: number) { this.setAttribute('density', String(v)); }

  get draw(): KolamDraw { return oneOf(this.getAttribute('draw'), DRAWS, DEFAULTS.draw); }
  set draw(v: KolamDraw) { this.setAttribute('draw', v); }

  get noDots(): boolean { return this.hasAttribute('no-dots'); }
  set noDots(v: boolean) { this.toggleAttribute('no-dots', !!v); }

  get weight(): number { return num(this.getAttribute('weight'), DEFAULTS.weight); }
  set weight(v: number) { this.setAttribute('weight', String(v)); }

  get progress(): number { return num(this.getAttribute('progress'), DEFAULTS.progress); }
  set progress(v: number) { this.setAttribute('progress', String(v)); }

  get delay(): number { return num(this.getAttribute('delay'), DEFAULTS.delay); }
  set delay(v: number) { this.setAttribute('delay', String(v)); }

  get duration(): number { return num(this.getAttribute('duration'), this.draw === 'hand' ? DEFAULTS.handDuration : DEFAULTS.duration); }
  set duration(v: number) { this.setAttribute('duration', String(v)); }

  get period(): number { return num(this.getAttribute('period'), DEFAULTS.period); }
  set period(v: number) { this.setAttribute('period', String(v)); }

  get label(): string | null { return this.getAttribute('label'); }
  set label(v: string | null) { this.#text('label', v); }

  #text(name: string, v: string | null | undefined): void { if (v === null || v === undefined) this.removeAttribute(name); else this.setAttribute(name, v); }

  connectedCallback(): void {
    upgradeProperties(this, PROPS);
    this.#svg ??= makeShadow(this).svg;
    this.#syncAria();
    if (typeof matchMedia === 'function') {
      this.#mq = matchMedia('(prefers-reduced-motion: reduce)');
      this.#mq.addEventListener?.('change', this.#onMotion);
    }
    this.#arm();
    this.#schedule();
  }

  disconnectedCallback(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#stopHand?.();
    this.#stopHand = null;
    this.#mq?.removeEventListener?.('change', this.#onMotion);
    this.#mq = null;
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue) return;
    if (name === 'label') { this.#syncAria(); return; }
    if (this.isConnected) {
      // Every redraw restarts the CSS cycle, so the timer restarts with it.
      this.#arm();
      this.#schedule();
    }
  }

  #reduced(): boolean {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  #periodMs(): number { return Math.max(100, this.period); }

  #cycling(): boolean { return this.draw === 'cycle' && !this.#reduced(); }

  // (Re)arm the cycle timer: one pending timeout at most, only while cycling.
  #arm(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    if (!this.#cycling()) { this.#gen = 0; return; }
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      this.#gen++;
      this.#arm();
      this.#schedule();
    }, this.#periodMs());
  }

  #syncAria(): void {
    const asked = this.getAttribute('label');
    const label = asked === 'auto' ? this.#described || 'Kolam' : asked;
    if (label) {
      this.removeAttribute('aria-hidden');
      if (!this.hasAttribute('role')) this.#ownRole = true;
      this.setAttribute('role', 'img');
      if (!this.hasAttribute('aria-label')) this.#ownLabel = true;
      this.setAttribute('aria-label', label);
    } else {
      // Only remove what this element set; author-set role/aria-label survive.
      if (this.#ownRole) this.removeAttribute('role');
      if (this.#ownLabel) this.removeAttribute('aria-label');
      this.#ownRole = this.#ownLabel = false;
      this.setAttribute('aria-hidden', 'true');
    }
  }

  #schedule(): void {
    if (this.#pending) return;
    this.#pending = true;
    queueMicrotask(() => {
      this.#pending = false;
      if (this.isConnected) this.#render();
    });
  }

  #render(): void {
    const svg = this.#svg;
    if (!svg) return;
    const cols = this.cols;
    const rows = this.rows ?? cols;
    const mode = this.draw;
    this.#stopHand?.();
    this.#stopHand = null;
    let seed = this.seed;
    let density = this.density;
    if (this.#cycling()) {
      // Each generation is the seed's next design, with the mirror density swung so the
      // series moves between rings, lattices and long weaves.
      seed = `${seed}~${this.#salt}~${this.#gen}`;
      density = Math.min(0.6, Math.max(0.15, density + DENSITY_SWING[hashSeed(seed) % DENSITY_SWING.length]));
    }
    const singleLine = this.singleLine;
    const { line, rounded } = this;
    const k = coded(this.mirrors, singleLine, line, rounded)
      ?? design({ cols, rows, seed, symmetry: this.symmetry, density, grid: this.grid, thickness: this.thickness, pattern: this.pattern, singleLine, line, rounded });
    this.#described = describeKolam(k);
    if (this.label === 'auto') this.#syncAria();
    svg.setAttribute('class', mode === 'enter' ? 'kolam-draw' : mode === 'hand' ? 'kolam-hand' : mode === 'loop' ? 'kolam-loop' : this.#cycling() ? 'kolam-cycle' : '');
    svg.style.setProperty('--kolam-delay', `${this.delay}ms`);
    svg.style.setProperty('--kolam-dur', `${this.duration}ms`);
    svg.style.setProperty('--kolam-period', `${this.#periodMs()}ms`);
    const weight = this.weight;
    const progress = Math.min(1, Math.max(0, this.progress));
    const palette = colours(this.palette);
    const lines = paint(svg, k, { weight, progress, palette, noDots: this.noDots, fill: colours(this.fill) });
    if (mode !== 'none' && progress === 1 && !this.#reduced()) bakeChalk(svg, k, lines, weight);
    if (mode === 'hand' && progress === 1 && !this.#reduced()) {
      // The pullis are set out first, as in `enter`.
      this.#stopHand = drawByHand(svg, k, lines, weight, Math.max(0, this.delay) + 420, this.duration, palette);
    }
  }
}

declare global {
  interface HTMLElementTagNameMap { 'kolam-art': KolamArt }
}

if (typeof customElements !== 'undefined' && !customElements.get('kolam-art')) {
  customElements.define('kolam-art', KolamArt);
}
