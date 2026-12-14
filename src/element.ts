/**
 * `<kolam-art>`: a dependency-free custom element that draws a seeded kolam.
 * Browser-only entry (`kolam-engine/element`); the pure core stays in `kolam-engine`.
 *
 * Importing this module in an environment without a DOM (Node) is safe and does
 * nothing: the class below extends an empty stand-in and nothing is registered.
 * In such an environment `KolamArt` must not be instantiated.
 */
import { generateKolam, type Kolam, type KolamSymmetry } from './index.js';

export type KolamDraw = 'none' | 'enter' | 'loop' | 'cycle';

const SVG_NS = 'http://www.w3.org/2000/svg';
const DEFAULTS = {
  cols: 5, symmetry: 'd4' as KolamSymmetry, density: 0.35, draw: 'none' as KolamDraw,
  weight: 2.2, progress: 1, delay: 0, duration: 2400, period: 14000,
};
const SYMMETRIES: readonly string[] = ['d4', 'd2', 'none'];
const DRAWS: readonly string[] = ['none', 'enter', 'loop', 'cycle'];
const PROPS = ['seed', 'cols', 'rows', 'symmetry', 'density', 'draw', 'noDots', 'weight', 'progress', 'delay', 'duration', 'period', 'label'] as const;

const STYLE = `:host{display:block}
svg{display:block;width:100%;height:auto;overflow:visible}
.kolam-line{fill:none;stroke:var(--kolam,currentColor);stroke-linecap:round;stroke-linejoin:round}
.kolam-dot{fill:var(--kolam-dot,currentColor)}`;

const CACHE_MAX = 96;
const cache = new Map<string, Kolam>();
function design(cols: number, rows: number, symmetry: KolamSymmetry, density: number, seed: string): Kolam {
  const key = `${cols}x${rows}|${symmetry}|${density}|${seed}`;
  let k = cache.get(key);
  if (!k) {
    try {
      k = generateKolam({ cols, rows, seed, symmetry, density });
    } catch {
      // The core throws on a grid with no interior mirror nodes (1x1); draw the dot alone.
      k = pulliOnly(cols, rows);
    }
    cache.set(key, k);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
  }
  return k;
}

function pulliOnly(cols: number, rows: number): Kolam {
  const c = Math.max(1, Math.floor(cols)), r = Math.max(1, Math.floor(rows)), u = 12;
  const dots = [];
  for (let j = 0; j < r; j++) {
    for (let i = 0; i < c; i++) {
      dots.push({ x: (2 * i + 1) * u, y: (2 * j + 1) * u, order: Math.hypot(i + 0.5 - c / 2, j + 0.5 - r / 2) / (Math.hypot(c / 2, r / 2) || 1) });
    }
  }
  return { width: 2 * c * u, height: 2 * r * u, dots, loops: [], lengths: [], mirrors: new Map() };
}

function num(v: string | null, fallback: number): number {
  if (v === null || v.trim() === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

// Node (no DOM): extend an empty stand-in so the module still loads.
const Base = (typeof HTMLElement !== 'undefined' ? HTMLElement : class {}) as typeof HTMLElement;

export class KolamArt extends Base {
  static observedAttributes = ['seed', 'cols', 'rows', 'symmetry', 'density', 'draw', 'no-dots', 'weight', 'progress', 'delay', 'duration', 'period', 'label'];

  #root: ShadowRoot | null = null;
  #svg: SVGSVGElement | null = null;
  #pending = false;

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
    this.#schedule();
  }

  attributeChangedCallback(name: string): void {
    if (name === 'label') this.#syncAria();
    if (this.isConnected) this.#schedule();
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
      this.setAttribute('role', 'img');
      this.setAttribute('aria-label', label);
    } else {
      this.removeAttribute('role');
      this.removeAttribute('aria-label');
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
    const k = design(cols, rows, this.symmetry, this.density, this.seed);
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
