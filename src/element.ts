/**
 * `<kolam-art>`: a dependency-free custom element that draws a seeded kolam.
 * Browser-only entry (`kolam-engine/element`); the pure core stays in `kolam-engine`.
 *
 * Importing this module in an environment without a DOM (Node) is safe and does
 * nothing: the class below extends an empty stand-in and nothing is registered.
 * In such an environment `KolamArt` must not be instantiated.
 */
import { generateKolam, hashSeed, kolamFromCode, type Kolam, type KolamGrid, type KolamOptions, type KolamSymmetry } from './index.js';

export type KolamDraw = 'none' | 'enter' | 'loop' | 'cycle';

const SVG_NS = 'http://www.w3.org/2000/svg';
const DEFAULTS = {
  cols: 5, grid: 'square' as KolamGrid, symmetry: 'd4' as KolamSymmetry, density: 0.35, draw: 'none' as KolamDraw,
  weight: 2.2, progress: 1, delay: 0, duration: 2400, period: 14000,
};
const SYMMETRIES: readonly string[] = ['d4', 'd2', 'none'];
const GRIDS: readonly string[] = ['square', 'diamond'];
const DRAWS: readonly string[] = ['none', 'enter', 'loop', 'cycle'];
const PROPS = ['seed', 'cols', 'rows', 'symmetry', 'density', 'draw', 'noDots', 'weight', 'progress', 'delay', 'duration', 'period', 'label', 'grid', 'singleLine', 'mirrors'] as const;

/**
 * Dash length for the tracing animations, in path lengths (`pathLength` is 1). Browsers measure curves
 * only approximately, so a dash of exactly 1 can end short and leave a finished loop open.
 */
const DASH = 1.02;

const STYLE = `:host{display:block}
:host([hidden]){display:none}
svg{display:block;width:100%;height:auto;overflow:visible}
.kolam-line{fill:none;stroke:var(--kolam,currentColor);stroke-linecap:round;stroke-linejoin:round}
.kolam-dot{fill:var(--kolam-dot,currentColor)}
@keyframes kolam-trace { from { stroke-dashoffset: ${DASH}; opacity: 0; } 3% { opacity: 1; } to { stroke-dashoffset: 0; } }
@keyframes kolam-dot-in { from { transform: scale(0); opacity: 0; } 60% { transform: scale(1.35); opacity: 1; } to { transform: none; } }
@keyframes kolam-loop { 0% { stroke-dashoffset: ${DASH}; } 46%, 58% { stroke-dashoffset: 0; } 100% { stroke-dashoffset: -${DASH}; } }
.kolam-draw .kolam-line, .kolam-loop .kolam-line { stroke-dasharray: ${DASH} ${DASH}; }
.kolam-draw .kolam-line {
  animation: kolam-trace var(--kolam-dur, 2.4s) cubic-bezier(0.55, 0.1, 0.3, 1) calc(var(--kolam-delay, 0ms) + 420ms + var(--j, 0) * var(--kolam-stagger, 160ms)) both;
}
.kolam-draw .kolam-dot {
  transform-box: fill-box;
  transform-origin: center;
  animation: kolam-dot-in 0.5s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)) calc(var(--kolam-delay, 0ms) + var(--o, 0) * 420ms) both;
}
.kolam-loop .kolam-line { animation: kolam-loop var(--kolam-dur, 2.6s) cubic-bezier(0.6, 0, 0.3, 1) infinite; }
@keyframes kolam-cycle-line {
  0%, 6% { stroke-dashoffset: ${DASH}; opacity: 0; }
  7% { opacity: 1; }
  40% { stroke-dashoffset: 0; }
  74% { stroke-dashoffset: 0; }
  95% { stroke-dashoffset: -${DASH}; opacity: 1; }
  100% { stroke-dashoffset: -${DASH}; opacity: 0; }
}
@keyframes kolam-cycle-dot {
  0% { transform: scale(0); opacity: 0; }
  5% { transform: scale(1.3); opacity: 1; }
  8%, 84% { transform: none; opacity: 1; }
  100% { transform: scale(0.3); opacity: 0; }
}
.kolam-cycle .kolam-line {
  stroke-dasharray: ${DASH} ${DASH};
  animation: kolam-cycle-line var(--kolam-period, 14s) cubic-bezier(0.45, 0.05, 0.35, 1) both;
}
.kolam-cycle .kolam-dot {
  transform-box: fill-box;
  transform-origin: center;
  animation: kolam-cycle-dot var(--kolam-period, 14s) var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)) calc(var(--o, 0) * 0.04 * var(--kolam-period, 14s)) both;
}
@media (prefers-reduced-motion: reduce) { * { animation: none !important } }`;

const DENSITY_SWING = [-0.15, -0.1, -0.04, 0, 0.06, 0.14, 0.2];

const CACHE_MAX = 96;
const cache = new Map<string, Kolam>();
function cached<T extends Kolam | null>(key: string, make: () => T): Kolam | T {
  const hit = cache.get(key);
  if (hit) return hit;
  const made = make();
  if (!made) return made;
  // A 1x1 grid has nowhere to weave: draw the dot alone, without the ring round it.
  const k: Kolam = made.cols === 1 && made.rows === 1 ? { ...made, loops: [], lengths: [] } : made;
  cache.set(key, k);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
  return k;
}

function design(o: KolamOptions): Kolam {
  return cached(`${o.cols}x${o.rows}|${o.grid}|${o.symmetry}|${o.density}|${o.singleLine}|${o.seed}`, () => generateKolam(o));
}

/** The design a `mirrors` code spells out, or null when there is none or it is not valid. */
function coded(code: string | null, singleLine: boolean): Kolam | null {
  return code ? cached(`code|${singleLine}|${code}`, () => kolamFromCode(code, { singleLine })) : null;
}

function num(v: string | null, fallback: number): number {
  if (v === null || v.trim() === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

// Node (no DOM): extend an empty stand-in so the module still loads.
const Base = (typeof HTMLElement !== 'undefined' ? HTMLElement : class {}) as typeof HTMLElement;

export class KolamArt extends Base {
  static observedAttributes = ['seed', 'cols', 'rows', 'symmetry', 'density', 'draw', 'no-dots', 'weight', 'progress', 'delay', 'duration', 'period', 'label', 'grid', 'single-line', 'mirrors'];

  #root: ShadowRoot | null = null;
  #svg: SVGSVGElement | null = null;
  #pending = false;
  #gen = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #salt = Math.random().toString(36).slice(2, 10);
  #ownRole = false;
  #ownLabel = false;
  #mq: MediaQueryList | null = null;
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

  get symmetry(): KolamSymmetry {
    const v = this.getAttribute('symmetry');
    return v !== null && SYMMETRIES.includes(v) ? (v as KolamSymmetry) : DEFAULTS.symmetry;
  }
  set symmetry(v: KolamSymmetry) { this.setAttribute('symmetry', v); }

  get grid(): KolamGrid {
    const v = this.getAttribute('grid');
    return v !== null && GRIDS.includes(v) ? (v as KolamGrid) : DEFAULTS.grid;
  }
  set grid(v: KolamGrid) { this.setAttribute('grid', v); }

  get singleLine(): boolean { return this.hasAttribute('single-line'); }
  set singleLine(v: boolean) { this.toggleAttribute('single-line', !!v); }

  /** A `kolamCode`. When valid it decides the whole design, and seed, cols, rows, grid, symmetry and density are not used. */
  get mirrors(): string | null { return this.getAttribute('mirrors'); }
  set mirrors(v: string | null) { if (v === null || v === undefined) this.removeAttribute('mirrors'); else this.setAttribute('mirrors', v); }

  get density(): number { return num(this.getAttribute('density'), DEFAULTS.density); }
  set density(v: number) { this.setAttribute('density', String(v)); }

  get draw(): KolamDraw {
    const v = this.getAttribute('draw');
    return v !== null && DRAWS.includes(v) ? (v as KolamDraw) : DEFAULTS.draw;
  }
  set draw(v: KolamDraw) { this.setAttribute('draw', v); }

  get noDots(): boolean { return this.hasAttribute('no-dots'); }
  set noDots(v: boolean) { this.toggleAttribute('no-dots', !!v); }

  get weight(): number { return num(this.getAttribute('weight'), DEFAULTS.weight); }
  set weight(v: number) { this.setAttribute('weight', String(v)); }

  get progress(): number { return num(this.getAttribute('progress'), DEFAULTS.progress); }
  set progress(v: number) { this.setAttribute('progress', String(v)); }

  get delay(): number { return num(this.getAttribute('delay'), DEFAULTS.delay); }
  set delay(v: number) { this.setAttribute('delay', String(v)); }

  get duration(): number { return num(this.getAttribute('duration'), DEFAULTS.duration); }
  set duration(v: number) { this.setAttribute('duration', String(v)); }

  get period(): number { return num(this.getAttribute('period'), DEFAULTS.period); }
  set period(v: number) { this.setAttribute('period', String(v)); }

  get label(): string | null { return this.getAttribute('label'); }
  set label(v: string | null) { if (v === null || v === undefined) this.removeAttribute('label'); else this.setAttribute('label', v); }

  connectedCallback(): void {
    this.#upgradeProperties();
    this.#ensureShadow();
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

  // Lazy-property upgrade: a framework may have set a value on the bare element
  // before this class was defined; that own property shadows the accessor.
  #upgradeProperties(): void {
    for (const prop of PROPS) {
      if (Object.prototype.hasOwnProperty.call(this, prop)) {
        const value = (this as any)[prop];
        delete (this as any)[prop];
        (this as any)[prop] = value;
      }
    }
  }

  #ensureShadow(): void {
    if (this.#root) return;
    const root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = STYLE;
    const svg = document.createElementNS(SVG_NS, 'svg') as SVGSVGElement;
    svg.setAttribute('part', 'svg');
    svg.setAttribute('focusable', 'false');
    root.append(style, svg);
    this.#root = root;
    this.#svg = svg;
  }

  #syncAria(): void {
    const label = this.getAttribute('label');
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
    let seed = this.seed;
    let density = this.density;
    if (this.#cycling()) {
      // Each generation is the seed's next design, with the mirror density swung so the
      // series moves between rings, lattices and long weaves.
      seed = `${seed}~${this.#salt}~${this.#gen}`;
      density = Math.min(0.6, Math.max(0.15, density + DENSITY_SWING[hashSeed(seed) % DENSITY_SWING.length]));
    }
    const singleLine = this.singleLine;
    const k = coded(this.mirrors, singleLine)
      ?? design({ cols, rows, seed, symmetry: this.symmetry, density, grid: this.grid, singleLine });
    svg.setAttribute('class', mode === 'enter' ? 'kolam-draw' : mode === 'loop' ? 'kolam-loop' : this.#cycling() ? 'kolam-cycle' : '');
    svg.style.setProperty('--kolam-delay', `${this.delay}ms`);
    svg.style.setProperty('--kolam-dur', `${this.duration}ms`);
    svg.style.setProperty('--kolam-period', `${this.#periodMs()}ms`);
    const weight = this.weight;
    const progress = Math.min(1, Math.max(0, this.progress));
    const dotR = Math.max(1.6, +(weight * 0.95).toFixed(4));

    svg.setAttribute('viewBox', `-2 -2 ${k.width + 4} ${k.height + 4}`);
    const g = document.createElementNS(SVG_NS, 'g');
    const loops = progress < 1 ? k.loops.slice(0, 1) : k.loops;
    loops.forEach((d, i) => {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('class', 'kolam-line');
      p.setAttribute('pathLength', '1');
      p.setAttribute('d', d);
      p.setAttribute('stroke-width', String(weight));
      p.style.setProperty('--j', String(i));
      if (progress < 1) {
        p.style.strokeDasharray = `${progress} 1`;
      }
      g.appendChild(p);
    });
    if (!this.noDots) {
      for (const dot of k.dots) {
        const c = document.createElementNS(SVG_NS, 'circle');
        c.setAttribute('class', 'kolam-dot');
        c.setAttribute('cx', String(dot.x));
        c.setAttribute('cy', String(dot.y));
        c.setAttribute('r', String(dotR));
        c.style.setProperty('--o', String(dot.order));
        g.appendChild(c);
      }
    }
    svg.replaceChildren(g);
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('kolam-art')) {
  customElements.define('kolam-art', KolamArt);
}
