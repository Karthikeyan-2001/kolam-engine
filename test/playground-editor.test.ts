// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { MirrorOverlay, clearMirrors, flipMirror } from '../playground/editor';
import { generateKolam, kolamFromCode, mirrorImages, type Kolam } from '../src/index';

const base = (grid: 'square' | 'diamond' = 'square') => generateKolam({ cols: 5, rows: 5, seed: 'e', symmetry: 'd4', grid });
const changed = (a: Kolam, b: Kolam) => [...a.mirrors].filter(([k, v]) => b.mirrors.get(k) !== v).map(([k]) => k);

describe('mirror editing', () => {
  it('flips one mirror, and flipping again restores it', () => {
    const k = base();
    const once = kolamFromCode(flipMirror(k, '2,1', 'none'))!;
    expect(changed(k, once)).toEqual(['2,1']);
    expect(kolamFromCode(flipMirror(once, '2,1', 'none'))).toEqual(k);
  });

  it('repeats an edit to keep the symmetry', () => {
    for (const grid of ['square', 'diamond'] as const) {
      const k = base(grid);
      for (const key of k.mirrors.keys()) {
        const next = kolamFromCode(flipMirror(k, key, 'd4'))!;
        expect(next.symmetry).toBe('d4');
        expect(changed(k, next).sort()).toEqual(mirrorImages(k, key, 'd4').sort());
      }
    }
  });

  it('clears', () => {
    expect([...kolamFromCode(clearMirrors(base()))!.mirrors.values()].some(Boolean)).toBe(false);
  });
});

describe('overlay', () => {
  it('marks the mirrors, flips on click and Space, and keeps focus across edits', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg') as SVGSVGElement;
    document.body.append(svg);
    let k = base();
    const overlay = new MirrorOverlay(svg, (key) => { k = kolamFromCode(flipMirror(k, key, 'none'))!; overlay.show(k); });
    overlay.show(k);
    const nodes = [...svg.querySelectorAll<SVGGElement>('.node')];
    expect(nodes).toHaveLength(40);
    expect(nodes.map((n) => n.getAttribute('aria-checked') === 'true')).toEqual([...k.mirrors.values()]);
    expect(nodes.filter((n) => n.getAttribute('tabindex') === '0')).toHaveLength(1);

    const was = nodes[3].getAttribute('aria-checked');
    nodes[3].querySelector('.hit')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(nodes[3].getAttribute('aria-checked')).not.toBe(was);
    expect(document.activeElement).toBe(nodes[3]);
    nodes[3].dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(nodes[3].getAttribute('aria-checked')).toBe(was);

    // The arrow keys can reach every mirror.
    for (const [key, i] of [['ArrowRight', 4], ['ArrowDown', 9], ['ArrowLeft', 8]] as const) {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      expect(nodes.indexOf(document.activeElement as unknown as SVGGElement)).toBe(i);
    }
    expect(nodes.filter((n) => n.getAttribute('tabindex') === '0')).toHaveLength(1);
  });

  it('works on every grid: marks sit between two pullis and all are reachable with the arrow keys', () => {
    for (const grid of ['square', 'diamond', 'staggered', 'frame', 'circle', 'cross', 'star', 'heart', 'hexagon', 'triangle'] as const) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg') as SVGSVGElement;
      document.body.append(svg);
      const k = generateKolam({ cols: 4, rows: 5, seed: 1, grid });
      new MirrorOverlay(svg, () => {}).show(k);
      const nodes = [...svg.querySelectorAll<SVGGElement>('.node')];
      expect(nodes).toHaveLength(k.mirrors.size);
      for (const n of nodes) expect(n.getAttribute('aria-label')).toMatch(/^Mirror between row \d+, dot \d+ and row \d+, dot \d+$/);
      expect(new Set(nodes.map((n) => n.getAttribute('aria-label'))).size).toBe(nodes.length);
      nodes[0].focus();
      const seen = new Set<Element | null>([document.activeElement]);
      for (let i = 0; i < nodes.length; i++) {
        document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        seen.add(document.activeElement);
      }
      expect(seen.size).toBe(nodes.length);
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      expect(document.activeElement).not.toBe(nodes.at(-1));
    }
  });
});
