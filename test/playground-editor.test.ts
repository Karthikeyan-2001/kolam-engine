// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { MirrorOverlay, clearMirrors, flipMirror, mirrorImages } from '../playground/editor';
import { generateKolam, kolamFromCode, type Kolam } from '../src/index';

const base = (grid: 'square' | 'diamond' = 'square') => generateKolam({ cols: 5, rows: 5, seed: 'e', symmetry: 'd4', grid });
const changed = (a: Kolam, b: Kolam) => [...a.mirrors].filter(([k, v]) => b.mirrors.get(k) !== v).map(([k]) => k);

describe('mirror editing', () => {
  it('flips one mirror, and flipping again restores it', () => {
    const k = base();
    const once = kolamFromCode(flipMirror(k, 2, 1, 'none'))!;
    expect(changed(k, once)).toEqual(['2,1']);
    expect(kolamFromCode(flipMirror(once, 2, 1, 'none'))).toEqual(k);
  });

  it('repeats an edit to keep the symmetry', () => {
    for (const grid of ['square', 'diamond'] as const) {
      const k = base(grid);
      for (const key of k.mirrors.keys()) {
        const [x, y] = key.split(',').map(Number);
        const next = kolamFromCode(flipMirror(k, x, y, 'd4'))!;
        expect(next.symmetry).toBe('d4');
        expect(changed(k, next).sort()).toEqual(mirrorImages(k, x, y, 'd4').sort());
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
    const overlay = new MirrorOverlay(svg, (x, y) => { k = kolamFromCode(flipMirror(k, x, y, 'none'))!; overlay.show(k); });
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
});
