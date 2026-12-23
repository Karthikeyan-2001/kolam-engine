import { kolamCode, kolamNodes, mirrorImages, type Kolam, type KolamNode, type KolamSymmetry } from '../src/index';

/** The code after flipping one mirror and setting its images to match. */
export function flipMirror(k: Kolam, key: string, symmetry: KolamSymmetry): string {
  const mirrors = new Map(k.mirrors);
  const on = !mirrors.get(key);
  for (const image of mirrorImages(k, key, symmetry)) if (mirrors.has(image)) mirrors.set(image, on);
  return kolamCode({ ...k, mirrors });
}

/** The code of the same grid with no mirrors at all. */
export function clearMirrors(k: Kolam): string {
  return kolamCode({ ...k, mirrors: new Map() });
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The clickable marks laid over the kolam. Rebuilt only when the grid changes, so focus survives an edit. */
export class MirrorOverlay {
  #shape = '';
  #nodes = new Map<string, SVGGElement>();
  #places: KolamNode[] = [];
  #current = '';

  constructor(private readonly svg: SVGSVGElement, onFlip: (key: string) => void) {
    const flip = (g: Element | null | undefined): void => {
      const key = (g as SVGGElement | null)?.dataset.node;
      if (!key) return;
      this.#focus(key);
      onFlip(key);
    };
    svg.addEventListener('click', (e) => flip((e.target as Element).closest('.node')));
    svg.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === ' ' || e.key === 'Enter') flip(this.#nodes.get(this.#current));
      else if (!this.#move(e.key)) return;
      e.preventDefault();
    });
  }

  show(k: Kolam): void {
    const shape = `${k.cols}x${k.rows}${k.grid}${k.thickness}`;
    if (shape !== this.#shape) this.#rebuild(k, shape);
    for (const [key, g] of this.#nodes) g.setAttribute('aria-checked', String(k.mirrors.get(key) === true));
  }

  #rebuild(k: Kolam, shape: string): void {
    this.#shape = shape;
    this.#nodes.clear();
    this.svg.setAttribute('viewBox', `-2 -2 ${k.width + 4} ${k.height + 4}`);
    this.#places = kolamNodes(k);
    const rows = [...new Set(k.dots.map((d) => d.y))].sort((a, b) => a - b);
    /** "row 2, dot 3": where a pulli is, counting along its own row. */
    const nameOf = (dot: { x: number; y: number }): string => {
      const inRow = k.dots.filter((d) => d.y === dot.y).sort((a, b) => a.x - b.x);
      return `row ${rows.indexOf(dot.y) + 1}, dot ${inRow.findIndex((d) => d.x === dot.x) + 1}`;
    };
    for (const { key, x: cx, y: cy, angle } of this.#places) {
      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('class', 'node');
      g.setAttribute('role', 'switch');
      g.setAttribute('tabindex', '-1');
      g.dataset.node = key;
      const sides = k.dots.filter((d) => Math.hypot(d.x - cx, d.y - cy) < k.spacing * 0.6);
      g.setAttribute('aria-label', `Mirror between ${sides.map(nameOf).join(' and ')}`);
      const make = (tag: string, cls: string, attrs: Record<string, number>): void => {
        const el = document.createElementNS(SVG_NS, tag);
        el.setAttribute('class', cls);
        for (const [n, v] of Object.entries(attrs)) el.setAttribute(n, String(v));
        g.appendChild(el);
      };
      make('circle', 'hit', { cx, cy, r: 8 });
      make('circle', 'spot', { cx, cy, r: 1.8 });
      const dx = 6 * Math.cos((angle * Math.PI) / 180), dy = 6 * Math.sin((angle * Math.PI) / 180);
      make('line', 'bar', { x1: cx - dx, y1: cy - dy, x2: cx + dx, y2: cy + dy });
      this.#nodes.set(key, g);
    }
    this.svg.replaceChildren(...this.#nodes.values());
    // One tab stop for the whole overlay; the arrow keys move inside it.
    this.#current = this.#nodes.keys().next().value ?? '';
    this.#nodes.get(this.#current)?.setAttribute('tabindex', '0');
  }

  #focus(key: string): void {
    this.#nodes.get(this.#current)?.setAttribute('tabindex', '-1');
    this.#current = key;
    const g = this.#nodes.get(key);
    g?.setAttribute('tabindex', '0');
    g?.focus({ preventScroll: true });
  }

  /** Left and right walk in reading order; up and down go to the nearest mirror in the next row. */
  #move(key: string): boolean {
    const keys = [...this.#nodes.keys()];
    const at = keys.indexOf(this.#current);
    if (at < 0) return false;
    let next: string | undefined;
    if (key === 'ArrowLeft') next = keys[at - 1];
    else if (key === 'ArrowRight') next = keys[at + 1];
    else if (key === 'ArrowUp' || key === 'ArrowDown') {
      const here = this.#places[at], sign = key === 'ArrowUp' ? -1 : 1;
      const beyond = this.#places.filter((p) => (p.y - here.y) * sign > 0.5);
      const nearestRow = Math.min(...beyond.map((p) => (p.y - here.y) * sign));
      next = beyond
        .filter((p) => (p.y - here.y) * sign < nearestRow + 0.5)
        .sort((p, q) => Math.abs(p.x - here.x) - Math.abs(q.x - here.x))[0]?.key;
    } else return false;
    if (next) this.#focus(next);
    return true;
  }
}
