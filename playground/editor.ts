import { kolamCode, type Kolam, type KolamSymmetry } from '../src/index';

/** All nodes that must change together with (x, y), in half units, to keep a symmetry. d4 needs a square kolam. */
export function mirrorImages(k: Pick<Kolam, 'cols' | 'rows'>, x: number, y: number, symmetry: KolamSymmetry): string[] {
  if (symmetry === 'none') return [`${x},${y}`];
  const W = 2 * k.cols, H = 2 * k.rows;
  const pts = [[x, y], [W - x, y], [x, H - y], [W - x, H - y]];
  if (symmetry === 'd4' && W === H) for (const [a, b] of pts.slice()) pts.push([b, a]);
  return [...new Set(pts.map(([a, b]) => `${a},${b}`))];
}

/** The code after flipping the mirror at (x, y) and setting its images to match. */
export function flipMirror(k: Kolam, x: number, y: number, symmetry: KolamSymmetry): string {
  const mirrors = new Map(k.mirrors);
  const on = !mirrors.get(`${x},${y}`);
  for (const key of mirrorImages(k, x, y, symmetry)) if (mirrors.has(key)) mirrors.set(key, on);
  return kolamCode({ ...k, mirrors });
}

/** The code of the same grid with no mirrors at all. */
export function clearMirrors(k: Kolam): string {
  return kolamCode({ ...k, mirrors: new Map() });
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const HALF = 12; // half the dot distance: the element draws at a spacing of 24

/** The clickable marks laid over the kolam. Rebuilt only when the grid changes, so focus survives an edit. */
export class MirrorOverlay {
  #shape = '';
  #nodes = new Map<string, SVGGElement>();
  #current = '';

  constructor(private readonly svg: SVGSVGElement, onFlip: (x: number, y: number) => void) {
    const flip = (g: Element | null | undefined): void => {
      const key = (g as SVGGElement | null)?.dataset.node;
      if (!key) return;
      this.#focus(key);
      const [x, y] = key.split(',').map(Number);
      onFlip(x, y);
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
    const shape = `${k.cols}x${k.rows}${k.grid}`;
    if (shape !== this.#shape) this.#rebuild(k, shape);
    for (const [key, g] of this.#nodes) g.setAttribute('aria-checked', String(k.mirrors.get(key) === true));
  }

  #rebuild(k: Kolam, shape: string): void {
    this.#shape = shape;
    this.#nodes.clear();
    this.svg.setAttribute('viewBox', `-2 -2 ${k.width + 4} ${k.height + 4}`);
    for (const key of k.mirrors.keys()) {
      const [x, y] = key.split(',').map(Number);
      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('class', 'node');
      g.setAttribute('role', 'switch');
      g.setAttribute('tabindex', '-1');
      g.dataset.node = key;
      // An even x lies between a left and a right pulli, so its mirror stands upright.
      const upright = x % 2 === 0;
      const row = Math.ceil(y / 2), col = Math.ceil(x / 2);
      g.setAttribute('aria-label', upright ? `Mirror in row ${row}, between columns ${col} and ${col + 1}` : `Mirror in column ${col}, between rows ${row} and ${row + 1}`);
      const cx = x * HALF, cy = y * HALF;
      const make = (tag: string, cls: string, attrs: Record<string, number>): void => {
        const el = document.createElementNS(SVG_NS, tag);
        el.setAttribute('class', cls);
        for (const [n, v] of Object.entries(attrs)) el.setAttribute(n, String(v));
        g.appendChild(el);
      };
      make('circle', 'hit', { cx, cy, r: 8 });
      make('circle', 'spot', { cx, cy, r: 1.8 });
      make('line', 'bar', upright ? { x1: cx, x2: cx, y1: cy - 6, y2: cy + 6 } : { x1: cx - 6, x2: cx + 6, y1: cy, y2: cy });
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
      const [x, y] = this.#current.split(',').map(Number);
      const row = (step: number): string | undefined => keys
        .map((k) => k.split(',').map(Number))
        .filter((p) => p[1] === y + step)
        .sort((p, q) => Math.abs(p[0] - x) - Math.abs(q[0] - x))[0]?.join(',');
      const step = key === 'ArrowUp' ? -1 : 1;
      next = row(step) ?? row(2 * step); // a single column has mirrors on every second line only
    } else return false;
    if (next) this.#focus(next);
    return true;
  }
}
