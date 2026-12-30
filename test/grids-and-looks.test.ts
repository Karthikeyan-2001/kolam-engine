import { describe, expect, it } from 'vitest';
import {
  describeKolam, generateKolam, kolamCells, kolamCode, kolamFrame, kolamFromCode, kolamNodes, kolamPlot, kolamSheet, kolamSvg, kolamTile, mirrorImages, prng,
  type Kolam, type KolamGrid, type KolamLine, type KolamOptions, type KolamPattern, type KolamSymmetry,
} from '../src/index';

const NEW: KolamGrid[] = ['staggered', 'frame', 'circle', 'cross', 'star', 'heart', 'hexagon', 'triangle'];
const LINES: KolamLine[] = ['round', 'pointed', 'double', 'chalk'];

function* randomOptions(n: number, grids: KolamGrid[]): Generator<KolamOptions> {
  for (let s = 0; s < n; s++) {
    const r = prng(s + 7);
    yield {
      cols: 1 + Math.floor(r() * 9), rows: 1 + Math.floor(r() * 9), seed: s, density: r(), thickness: 1 + Math.floor(r() * 3),
      symmetry: (['d4', 'd2', 'd1', 'none', 'r4', 'r2'] as KolamSymmetry[])[Math.floor(r() * 6)], grid: grids[Math.floor(r() * grids.length)], line: LINES[Math.floor(r() * 4)],
    };
  }
}

const dotRows = (k: Kolam) => {
  const rows = new Map<number, number>();
  for (const d of k.dots) rows.set(d.y, (rows.get(d.y) ?? 0) + 1);
  return [...rows.values()];
};
const points = (d: string) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [+m[1], +m[2]]);

describe('staggered and frame grids', () => {
  it('have the right dots', () => {
    expect(dotRows(generateKolam({ cols: 4, rows: 5, seed: 1, grid: 'staggered' }))).toEqual([4, 3, 4, 3, 4]);
    expect(dotRows(kolamFrame(5, 4, 1))).toEqual([5, 2, 2, 5]);
    expect(kolamFrame(6, 6, 1, { thickness: 2 }).dots).toHaveLength(32);
    // Thicker than it can be: every dot, and the thickness says how many rings there really are.
    expect(kolamFrame(5, 4, 1, { thickness: 9 })).toMatchObject({ thickness: 2, dots: { length: 20 } });
    // Too small to touch diagonally: a plain row.
    expect(generateKolam({ cols: 4, rows: 1, seed: 1, grid: 'staggered' })).toEqual(generateKolam({ cols: 4, rows: 1, seed: 1 }));
  });

  it('draw every step round every dot once, inside the picture, in any line style', () => {
    for (const o of randomOptions(400, NEW)) {
      const k = generateKolam(o);
      expect(Math.round(k.lengths.reduce((a, b) => a + b, 0) / (Math.SQRT2 * 12))).toBe(4 * k.dots.length);
      for (const [x, y] of points(k.strands.join(''))) {
        expect(x).toBeGreaterThan(-0.02);
        expect(y).toBeGreaterThan(-0.02);
        expect(x).toBeLessThan(k.width + 0.02);
        expect(y).toBeLessThan(k.height + 0.02);
      }
    }
  });

  it('give one line when asked, and codes that round-trip', () => {
    for (const o of randomOptions(400, NEW)) {
      const k = generateKolam({ ...o, singleLine: true });
      expect(k.loops).toHaveLength(1);
      expect(kolamFromCode(kolamCode(k), { line: o.line })).toEqual(k);
    }
  });

  it('report the symmetry the grid allows', () => {
    const of = (rows: number, symmetry: KolamSymmetry) => generateKolam({ cols: 5, rows, seed: 3, grid: 'staggered', symmetry }).symmetry;
    expect([of(5, 'd4'), of(5, 'd2'), of(6, 'd2')]).toEqual(['d2', 'd2', 'd1']);
    expect(generateKolam({ cols: 7, rows: 7, seed: 'one side', symmetry: 'd1' }).symmetry).toBe('d1');
  });

  it('cut the shapes out of the dots', () => {
    const rows = (grid: KolamGrid, cols: number, r = cols) => dotRows(generateKolam({ cols, rows: r, seed: 1, grid }));
    expect(rows('circle', 7)).toEqual([3, 5, 7, 7, 7, 5, 3]);
    expect(rows('cross', 7)).toEqual([3, 3, 7, 7, 7, 3, 3]);
    expect(rows('star', 7)).toEqual([1, 5, 5, 7, 5, 5, 1]);
    expect(rows('heart', 7)).toEqual([4, 7, 7, 7, 5, 3, 1]);
    expect(rows('hexagon', 5)).toEqual([3, 4, 5, 4, 3]);
    expect(rows('hexagon', 5, 3)).toEqual([4, 5, 4]);
    expect(rows('triangle', 5)).toEqual([1, 2, 3, 4, 5]);
    expect(rows('triangle', 5, 3)).toEqual([3, 4, 5]);
    // More rows than the slopes allow are left out, and a heart that is too small is a plain grid.
    expect(rows('hexagon', 2, 9)).toEqual([1, 2, 1]);
    expect(rows('triangle', 3, 9)).toEqual([1, 2, 3]);
    expect(generateKolam({ cols: 4, rows: 4, seed: 1, grid: 'heart' }).grid).toBe('square');
    expect(kolamFromCode('3x9t-A')).toBeNull();
  });

  it('codes name the grid, and near misses are refused', () => {
    expect(kolamCode(generateKolam({ cols: 2, rows: 2, seed: 1, grid: 'staggered', density: 0, passes: 0 }))).toBe('2x2s-A');
    expect(kolamCode({ ...kolamFrame(3, 3, 1), mirrors: new Map() })).toBe('3x3f1-AA');
    for (const bad of ['4x1s-A', '3x3f-AA', '3x3f0-AA', '3x3f3-AA', '3x3sf1-AA', '9999x9999s-A', '99999x99999f1-A']) expect(kolamFromCode(bad), bad).toBeNull();
  });
});

describe('turning symmetry and patterns', () => {
  const PATTERNS: KolamPattern[] = ['scatter', 'rings', 'diamonds', 'lattice'];
  const of = (o: Partial<KolamOptions>) => generateKolam({ cols: 7, rows: 7, seed: 's', ...o });
  const codes = (o: Partial<KolamOptions>, n = 200) => new Set(Array.from({ length: n }, (_, seed) => kolamCode(of({ ...o, seed }))));

  it('a pinwheel is the same after a turn, but not in a mirror', () => {
    for (const pattern of PATTERNS) {
      const k = of({ symmetry: 'r4', pattern, seed: 3 });
      for (const [key, on] of k.mirrors) {
        const [x, y] = key.split(',').map(Number);
        expect(k.mirrors.get(`${14 - y},${x}`)).toBe(on);
      }
      expect(k.symmetry).toBe('r4');
      expect(mirrorImages(k, '1,2', 'r4').sort()).toEqual(['1,2', '12,1', '13,12', '2,13']);
    }
    expect(of({ rows: 5, symmetry: 'r4' }).symmetry).toBe('r2');
    expect(of({ grid: 'heart', symmetry: 'r4', seed: 5 }).symmetry).toBe('none');
    expect(describeKolam(of({ symmetry: 'r4', seed: 3 }))).toContain('the same after a quarter turn');
  });

  it('turning gives small grids many more designs', () => {
    expect(codes({ symmetry: 'd4', cols: 5, rows: 5 }).size).toBeLessThan(30);
    expect(codes({ symmetry: 'r4', cols: 5, rows: 5 }).size).toBeGreaterThan(50);
  });

  it('patterns keep the symmetry, are never plain, and leave scatter as it was', () => {
    for (const pattern of PATTERNS) {
      for (const o of randomOptions(150, ['square', 'diamond', ...NEW])) {
        const k = generateKolam({ ...o, pattern });
        expect(kolamFromCode(kolamCode(k), { line: o.line })).toEqual(k);
        expect(generateKolam({ ...o, pattern, singleLine: true }).loops).toHaveLength(1);
      }
    }
    for (const pattern of PATTERNS) {
      for (let seed = 0; seed < 60; seed++) {
        const k = of({ pattern, symmetry: 'd4', seed });
        expect(k.symmetry).toBe('d4');
        expect([...k.mirrors.values()]).toContain(true);
      }
      expect([...of({ pattern, density: 0, passes: 0 }).mirrors.values()]).not.toContain(true);
    }
    expect(of({ pattern: 'scatter' })).toEqual(of({}));
    expect(of({ pattern: 'rings', wrap: true })).toEqual(of({ wrap: true }));
  });

  it('what the new seeds draw is locked', () => {
    const drawn = [...NEW.map((grid) => of({ grid, symmetry: 'd4' })), ...PATTERNS.flatMap((pattern) => (['d4', 'd2', 'd1', 'r4', 'r2', 'none'] as const).map((symmetry) => of({ pattern, symmetry })))];
    expect(drawn.map(kolamCode)).toMatchSnapshot();
  });
});

describe('editor helpers', () => {
  it('kolamNodes puts every mirror halfway between two pullis, at right angles to them', () => {
    for (const o of randomOptions(200, [...NEW, 'square', 'diamond'])) {
      const k = generateKolam(o);
      const nodes = kolamNodes(k);
      expect(nodes.map((n) => n.key).sort()).toEqual([...k.mirrors.keys()].sort());
      for (const n of nodes) {
        const near = k.dots.filter((d) => Math.abs(Math.hypot(d.x - n.x, d.y - n.y) - 12) < 0.05);
        expect(near).toHaveLength(2);
        const across = Math.atan2(near[1].y - near[0].y, near[1].x - near[0].x);
        expect(Math.cos(across - (n.angle * Math.PI) / 180)).toBeCloseTo(0, 2);
      }
    }
  });

  it('mirrorImages follows the reflections of the drawing', () => {
    const k = generateKolam({ cols: 5, rows: 5, seed: 1, grid: 'staggered' });
    const at = new Map(kolamNodes(k).map((n) => [n.key, n]));
    for (const n of at.values()) {
      for (const key of mirrorImages(k, n.key, 'd2')) {
        const m = at.get(key)!;
        expect(Math.min(Math.abs(m.x - n.x), Math.abs(m.x + n.x - k.width))).toBeLessThan(0.05);
        expect(Math.min(Math.abs(m.y - n.y), Math.abs(m.y + n.y - k.height))).toBeLessThan(0.05);
      }
    }
  });
});

describe('line styles', () => {
  const o: KolamOptions = { cols: 5, rows: 5, seed: 's', symmetry: 'd4' };
  it('never change the design', () => {
    const codes = LINES.map((line) => kolamCode(generateKolam({ ...o, line })));
    expect(new Set(codes).size).toBe(1);
    expect(generateKolam({ ...o, line: 'round' })).toEqual(generateKolam(o));
  });

  it('double draws two closed strands per loop, the same distance either side of it', () => {
    const k = generateKolam({ ...o, line: 'double' });
    expect(k.loops).toEqual(generateKolam(o).loops);
    expect(k.strands).toHaveLength(2 * k.loops.length);
    const ends = (d: string) => [...d.matchAll(/[MLC]([^MLCZ]+)/g)].map((m) => m[1].trim().split(' ').map(Number).slice(-2));
    k.loops.forEach((d, i) => {
      const mid = ends(d), left = ends(k.strands[2 * i]), right = ends(k.strands[2 * i + 1]);
      expect(left.at(-1)).toEqual(left[0]);
      mid.forEach(([x, y], n) => {
        expect((left[n][0] + right[n][0]) / 2).toBeCloseTo(x, 1);
        expect((left[n][1] + right[n][1]) / 2).toBeCloseTo(y, 1);
        expect(Math.hypot(left[n][0] - right[n][0], left[n][1] - right[n][1])).toBeCloseTo(3.84, 1);
      });
    });
  });

  it('work on seamless tiles, where chalk is drawn round', () => {
    const tile = { cols: 4, rows: 4, seed: 't', wrap: true };
    expect(generateKolam({ ...tile, line: 'double' }).strands).toHaveLength(2);
    expect(generateKolam({ ...tile, line: 'chalk' })).toEqual(generateKolam(tile));
  });
});

describe('cells', () => {
  it('one closed area round each pulli, in dot order, ringed from the centre', () => {
    for (const grid of ['square', 'diamond', 'staggered', 'frame'] as KolamGrid[]) {
      const k = generateKolam({ cols: 5, rows: 5, seed: 'c', grid });
      const cells = kolamCells(k);
      expect(cells).toHaveLength(k.dots.length);
      cells.forEach(({ d, ring }, i) => {
        const p = points(d);
        expect(p.at(-1)).toEqual(p[0]);
        expect(ring).toBeGreaterThanOrEqual(0);
        for (const [x, y] of p) expect(Math.hypot(x - k.dots[i].x, y - k.dots[i].y)).toBeLessThan(13);
      });
    }
    const rings = kolamCells(generateKolam({ cols: 3, rows: 3, seed: 1 })).map((c) => c.ring);
    expect(rings).toEqual([1, 1, 1, 1, 0, 1, 1, 1, 1]);
  });
});

describe('SVG output', () => {
  const k = generateKolam({ cols: 5, rows: 5, seed: 's', symmetry: 'd4' });

  it('palette, fill, dots and background', () => {
    const svg = kolamSvg(k, '#000', 2, 2, { palette: ['red', 'blue'], fill: ['pink'], dotColor: 'gold', background: '#fff', padding: 3 });
    expect(svg).toContain('viewBox="-3 -3 126 126"');
    expect([...svg.matchAll(/stroke="(\w+)"/g)].map((m) => m[1])).toEqual(k.loops.map((_, i) => ['red', 'blue'][i % 2]));
    expect(svg.match(/fill="pink"/g)).toHaveLength(25);
    expect(svg.match(/fill="gold"/g)).toHaveLength(25);
  });

  it('escapes colours and titles', () => {
    expect(kolamSvg(k, '"><script>', 1, 1, { background: '"><b>' })).not.toMatch(/<script>|<b>/);
    expect(kolamSheet(k, { title: 'Meena & <Arjun>' })).toContain('Meena &amp; &lt;Arjun&gt;');
  });

  it('chalk filters of different sizes do not share an id', () => {
    const id = (cols: number) => /filter id="([^"]+)"/.exec(kolamSvg(generateKolam({ cols, rows: cols, seed: 1, line: 'chalk' })))![1];
    expect(id(3)).not.toBe(id(4));
  });

  it('plot is in real millimetres with one path per line', () => {
    const one = generateKolam({ cols: 7, rows: 7, seed: 1, singleLine: true });
    const svg = kolamPlot(one, { width: 200 });
    expect(svg).toContain('width="200mm" height="200mm" viewBox="0 0 200 200"');
    expect(svg.match(/<path/g)).toHaveLength(1);
    expect(svg).not.toMatch(/transform|<circle/);
    expect(kolamPlot(one, { dots: 1 }).match(/<circle/g)).toHaveLength(49);
  });

  it('sheet has the paper size, an optional guide and a small finished copy', () => {
    expect(kolamSheet(k)).toContain('width="210mm" height="297mm"');
    expect(kolamSheet(k, { paper: 'letter' })).toContain('width="215.9mm"');
    expect(kolamSheet(k, { arrows: false }).match(/<path/g)).toHaveLength(2 * k.loops.length);
    expect(kolamSheet(k, { guide: false }).match(/<path/g)).toHaveLength(k.loops.length);
  });

  it('what needs a finite kolam refuses a tile', () => {
    const tile = kolamTile('t');
    for (const f of [kolamCode, kolamCells, kolamNodes, kolamPlot]) expect(() => f(tile)).toThrow(TypeError);
  });
});

describe('describeKolam', () => {
  it('says what the kolam is', () => {
    expect(describeKolam(generateKolam({ cols: 5, rows: 5, seed: 'a', singleLine: true }))).toBe('Kolam, 5 by 5 dots, drawn in one unbroken line, mirrored left to right and top to bottom');
    expect(describeKolam(kolamFrame(6, 4, 1))).toMatch(/^Kolam frame, 6 by 4 dots, drawn in /);
  });
});
