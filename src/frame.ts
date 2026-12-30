/**
 * `<kolam-frame>`: wraps its content in a woven kolam border that fits its size.
 * Browser-only entry (`kolam-engine/frame`); importing it without a DOM is safe and does nothing.
 */
import { generateKolam, type Kolam, type KolamLine, type KolamSymmetry } from './index.js';
import { bakeChalk } from './chalk.js';
import { Base, LINES, SYMMETRIES, colours, makeShadow, num, oneOf, paint, upgradeProperties } from './paint.js';

const ATTRS = ['seed', 'size', 'thickness', 'symmetry', 'density', 'single-line', 'line', 'rounded', 'palette', 'fill', 'weight', 'no-dots', 'draw', 'duration'];
const PROPS = ATTRS.map((a) => a.replace(/-(\w)/g, (_, c: string) => c.toUpperCase()));

/** The attributes of `<kolam-frame>`, for typed templates. */
export interface KolamFrameAttributes {
  seed?: string | number;
  size?: number | string;
  thickness?: number | string;
  symmetry?: KolamSymmetry;
  density?: number | string;
  'single-line'?: boolean | '';
  line?: KolamLine;
  rounded?: boolean | '';
  palette?: string;
  fill?: string;
  weight?: number | string;
  'no-dots'?: boolean | '';
  draw?: 'none' | 'enter';
  duration?: number | string;
}

/** Most dots along one side. A page-long frame gets wider dots instead of thousands of them. */
const MAX_SIDE = 400;

const CSS_TEXT = `
:host{position:relative;box-sizing:border-box;padding:calc(var(--_border, 24px) + var(--kolam-frame-gap, 12px))}
svg{position:absolute;inset:0;height:100%;pointer-events:none}`;

export class KolamFrame extends Base {
  static observedAttributes = ATTRS;

  #svg: SVGSVGElement | null = null;
  #watch: ResizeObserver | null = null;
  #pending = false;
  #drawn = '';

  get seed(): string { return this.getAttribute('seed') ?? ''; }
  set seed(v: string) { this.setAttribute('seed', String(v)); }

  /** Distance between two pullis in CSS pixels, before it is rounded to fit whole dots on every side. */
  get size(): number { return Math.max(6, num(this.getAttribute('size'), 24)); }
  set size(v: number) { this.setAttribute('size', String(v)); }

  get thickness(): number { return Math.min(8, Math.max(1, Math.floor(num(this.getAttribute('thickness'), 1)))); }
  set thickness(v: number) { this.setAttribute('thickness', String(v)); }

  get symmetry(): KolamSymmetry { return oneOf(this.getAttribute('symmetry'), SYMMETRIES, 'd2'); }
  set symmetry(v: KolamSymmetry) { this.setAttribute('symmetry', v); }

  get density(): number { return num(this.getAttribute('density'), 0.35); }
  set density(v: number) { this.setAttribute('density', String(v)); }

  get singleLine(): boolean { return this.hasAttribute('single-line'); }
  set singleLine(v: boolean) { this.toggleAttribute('single-line', !!v); }

  get line(): KolamLine { return oneOf(this.getAttribute('line'), LINES, 'round'); }
  set line(v: KolamLine) { this.setAttribute('line', v); }

  /** Turn in true quarter circles, as a hand does. */
  get rounded(): boolean { return this.hasAttribute('rounded'); }
  set rounded(v: boolean) { this.toggleAttribute('rounded', !!v); }

  get palette(): string | null { return this.getAttribute('palette'); }
  set palette(v: string | null) { this.#text('palette', v); }

  get fill(): string | null { return this.getAttribute('fill'); }
  set fill(v: string | null) { this.#text('fill', v); }

  get weight(): number { return num(this.getAttribute('weight'), 2.2); }
  set weight(v: number) { this.setAttribute('weight', String(v)); }

  get noDots(): boolean { return this.hasAttribute('no-dots'); }
  set noDots(v: boolean) { this.toggleAttribute('no-dots', !!v); }

  get draw(): 'none' | 'enter' { return oneOf(this.getAttribute('draw'), ['none', 'enter'] as const, 'none'); }
  set draw(v: 'none' | 'enter') { this.setAttribute('draw', v); }

  get duration(): number { return num(this.getAttribute('duration'), 2400); }
  set duration(v: number) { this.setAttribute('duration', String(v)); }

  #text(name: string, v: string | null | undefined): void { if (v === null || v === undefined) this.removeAttribute(name); else this.setAttribute(name, v); }

  connectedCallback(): void {
    upgradeProperties(this, PROPS);
    if (!this.#svg) {
      const { root, svg } = makeShadow(this, CSS_TEXT);
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('preserveAspectRatio', 'none');
      root.append(document.createElement('slot'));
      this.#svg = svg;
    }
    this.#setBorder();
    if (typeof ResizeObserver === 'function') {
      this.#watch = new ResizeObserver(() => this.#schedule());
      this.#watch.observe(this, { box: 'border-box' });
    }
    this.#schedule();
  }

  disconnectedCallback(): void {
    this.#watch?.disconnect();
    this.#watch = null;
  }

  attributeChangedCallback(_name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue || !this.isConnected) return;
    this.#setBorder();
    this.#schedule();
  }

  /** Room for the border. It depends on the attributes only, so drawing never changes the size being watched. */
  #setBorder(): void {
    this.#svg?.parentNode?.querySelector('style.border')?.remove();
    const style = document.createElement('style');
    style.className = 'border';
    style.textContent = `:host{--_border:${this.size * this.thickness}px}`;
    this.#svg?.after(style);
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
    // Layout size: a transform on the page does not change how many dots fit.
    const width = this.offsetWidth, height = this.offsetHeight;
    if (!svg || !width || !height) return;
    const { thickness, seed, symmetry, density, singleLine, line, rounded } = this;
    const step = Math.max(this.size, Math.max(width, height) / MAX_SIDE);
    const fit = (px: number) => Math.max(2 * thickness + 1, Math.round(px / step));
    const cols = fit(width), rows = fit(height);
    // Resizing within the same number of dots only stretches the drawing.
    const key = [cols, rows, ...ATTRS.map((a) => this.getAttribute(a))].join('|');
    if (key === this.#drawn) return;
    this.#drawn = key;
    const k: Kolam = generateKolam({ cols, rows, seed, symmetry, density, singleLine, line, rounded, thickness, grid: 'frame' });
    svg.setAttribute('class', this.draw === 'enter' ? 'kolam-draw' : '');
    svg.style.setProperty('--kolam-dur', `${this.duration}ms`);
    const lines = paint(svg, k, { weight: this.weight, noDots: this.noDots, palette: colours(this.palette), fill: colours(this.fill) });
    if (this.draw === 'enter') bakeChalk(svg, k, lines, this.weight);
  }
}

declare global {
  interface HTMLElementTagNameMap { 'kolam-frame': KolamFrame }
}

if (typeof customElements !== 'undefined' && !customElements.get('kolam-frame')) {
  customElements.define('kolam-frame', KolamFrame);
}
