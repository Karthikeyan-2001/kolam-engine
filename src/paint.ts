/** Shared by the custom elements: styles, attribute parsing and drawing a kolam into an `<svg>`. Internal. */
import { chalkFilter, chalkId, kolamCells, strandWidth, type Kolam, type KolamGrid, type KolamLine, type KolamPattern, type KolamSymmetry } from './index.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
export const SYMMETRIES: readonly KolamSymmetry[] = ['d4', 'd2', 'd1', 'r4', 'r2', 'none'];
export const GRIDS: readonly KolamGrid[] = ['square', 'diamond', 'staggered', 'frame', 'circle', 'cross', 'star', 'heart', 'hexagon', 'triangle'];
export const PATTERNS: readonly KolamPattern[] = ['scatter', 'rings', 'diamonds', 'lattice'];
export const LINES: readonly KolamLine[] = ['round', 'pointed', 'double', 'chalk'];

// Node (no DOM): extend an empty stand-in so the modules still load.
export const Base = (typeof HTMLElement !== 'undefined' ? HTMLElement : class {}) as typeof HTMLElement;

/**
 * Dash length for the tracing animations, in path lengths (`pathLength` is 1). Browsers measure curves
 * only approximately, so a dash of exactly 1 can end short and leave a finished loop open.
 */
export const DASH = 1.02;

export const STYLE = `:host{display:block}
:host([hidden]){display:none}
svg{display:block;width:100%;height:auto;overflow:visible}
.kolam-line{fill:none;stroke:var(--kolam,currentColor);stroke-linecap:round;stroke-linejoin:round}
.kolam-dot{fill:var(--kolam-dot,currentColor)}
.kolam-nib{fill:var(--kolam-nib,var(--kolam,currentColor))}
@keyframes kolam-trace { from { stroke-dashoffset: ${DASH}; opacity: 0; } 3% { opacity: 1; } to { stroke-dashoffset: 0; } }
@keyframes kolam-dot-in { from { transform: scale(0); opacity: 0; } 60% { transform: scale(1.35); opacity: 1; } to { transform: none; } }
@keyframes kolam-loop { 0% { stroke-dashoffset: ${DASH}; } 46%, 58% { stroke-dashoffset: 0; } 100% { stroke-dashoffset: -${DASH}; } }
.kolam-draw .kolam-line, .kolam-loop .kolam-line { stroke-dasharray: ${DASH} ${DASH}; }
.kolam-draw .kolam-line {
  animation: kolam-trace var(--kolam-dur, 2.4s) cubic-bezier(0.55, 0.1, 0.3, 1) calc(var(--kolam-delay, 0ms) + 420ms + var(--j, 0) * var(--kolam-stagger, 160ms)) both;
}
.kolam-draw .kolam-dot, .kolam-hand .kolam-dot {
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
@keyframes kolam-fill-in { from { opacity: 0; } to { opacity: 1; } }
.kolam-draw .kolam-cell { animation: kolam-fill-in 0.7s ease calc(var(--kolam-delay, 0ms) + 420ms + var(--kolam-dur, 2.4s) * 0.8 + var(--r, 0) * 70ms) both; }
.kolam-hand .kolam-cell { animation: kolam-fill-in 0.7s ease calc(var(--kolam-delay, 0ms) + 420ms + var(--kolam-dur, 9s) + var(--r, 0) * 70ms) both; }
@keyframes kolam-loop-fill { 0%, 40% { opacity: 0; } 50%, 58% { opacity: 1; } 68%, 100% { opacity: 0; } }
.kolam-loop .kolam-cell { animation: kolam-loop-fill var(--kolam-dur, 2.6s) ease infinite; }
@keyframes kolam-cycle-fill { 0%, 36% { opacity: 0; } 44%, 73% { opacity: 1; } 80%, 100% { opacity: 0; } }
.kolam-cycle .kolam-cell { animation: kolam-cycle-fill var(--kolam-period, 14s) ease both; }
@media (prefers-reduced-motion: reduce) { * { animation: none !important } }`;

export function num(v: string | null, fallback: number): number {
  if (v === null || v.trim() === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function oneOf<T extends string>(v: string | null, allowed: readonly T[], fallback: T): T {
  return v !== null && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

/** Colours separated by commas or spaces, `rgb(1, 2, 3)` and the like kept whole. Anything that is not a colour is dropped. */
export function colours(v: string | null): string[] {
  const parts = v?.match(/[\w-]+\((?:[^()]|\([^()]*\))*\)|[^\s,]+/g) ?? [];
  return typeof CSS !== 'undefined' && CSS.supports ? parts.filter((c) => CSS.supports('color', c)) : parts;
}

/**
 * Lazy-property upgrade: a framework may have set a value on the bare element
 * before its class was defined; that own property shadows the accessor.
 */
export function upgradeProperties(el: HTMLElement, props: readonly string[]): void {
  const bag = el as unknown as Record<string, unknown>;
  for (const prop of props) {
    if (!Object.prototype.hasOwnProperty.call(el, prop)) continue;
    const value = bag[prop];
    delete bag[prop];
    bag[prop] = value;
  }
}

/** A shadow root holding the styles and one empty `<svg part="svg">`. */
export function makeShadow(host: HTMLElement, extraCss = ''): { root: ShadowRoot; svg: SVGSVGElement } {
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = STYLE + extraCss;
  const svg = document.createElementNS(SVG_NS, 'svg') as SVGSVGElement;
  svg.setAttribute('part', 'svg');
  svg.setAttribute('focusable', 'false');
  root.append(style, svg);
  return { root, svg };
}

export function make<K extends keyof SVGElementTagNameMap>(tag: K, cls: string, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  if (cls) el.setAttribute('class', cls);
  for (const [name, v] of Object.entries(attrs)) el.setAttribute(name, String(v));
  return el;
}

export interface Look { weight: number; noDots: boolean; palette: string[]; fill: string[]; progress?: number }

export const dotRadius = (weight: number): number => Math.max(1.6, +(weight * 0.95).toFixed(4));

/** Replace the drawing in `svg`. Returns the painted lines, grouped by loop. */
export function paint(svg: SVGSVGElement, k: Kolam, { weight, noDots, palette, fill, progress = 1 }: Look): SVGPathElement[][] {
  svg.setAttribute('viewBox', `-2 -2 ${k.width + 4} ${k.height + 4}`);
  const g = make('g', '');
  if (fill.length && progress >= 1 && k.loops.length) {
    for (const cell of kolamCells(k)) {
      const p = make('path', 'kolam-cell', { d: cell.d });
      p.style.setProperty('fill', fill[cell.ring % fill.length]);
      p.style.setProperty('--r', String(cell.ring));
      g.appendChild(p);
    }
  }
  let lines: SVGGElement = g;
  if (k.line === 'chalk' && k.loops.length) {
    const defs = make('defs', '');
    defs.innerHTML = chalkFilter(k);
    lines = make('g', '', { filter: `url(#${chalkId(k)})` });
    g.append(defs, lines);
  }
  const perLoop = k.loops.length ? k.strands.length / k.loops.length : 1;
  const drawn: SVGPathElement[][] = [];
  const count = progress < 1 ? Math.min(1, k.loops.length) : k.loops.length;
  for (let i = 0; i < count; i++) {
    drawn.push(k.strands.slice(i * perLoop, (i + 1) * perLoop).map((d) => {
      const p = make('path', 'kolam-line', { pathLength: 1, d, 'stroke-width': strandWidth(k, weight) });
      p.style.setProperty('--j', String(i));
      if (palette.length) p.style.setProperty('stroke', palette[i % palette.length]);
      if (progress < 1) p.style.strokeDasharray = `${progress} 1`;
      lines.appendChild(p);
      return p;
    }));
  }
  if (!noDots) {
    const r = dotRadius(weight);
    for (const dot of k.dots) {
      const c = make('circle', 'kolam-dot', { cx: dot.x, cy: dot.y, r });
      c.style.setProperty('--o', String(dot.order));
      g.appendChild(c);
    }
  }
  svg.replaceChildren(g);
  return drawn;
}
