import { describe, expect, it } from 'vitest';
import { generateKolam, kolamCode, kolamFromCode, kolamTile, prng, type KolamGrid, type KolamOptions, type KolamSymmetry } from '../src/index';

const SYMMETRIES: KolamSymmetry[] = ['d4', 'd2', 'none'];

/** Dots per row, top to bottom. */
function rowCounts(cols: number, rows: number): number[] {
  const k = generateKolam({ cols, rows, seed: 1, grid: 'diamond' });
  const ys = [...new Set(k.dots.map((d) => d.y))].sort((a, b) => a - b);
  return ys.map((y) => k.dots.filter((d) => d.y === y).length);
}

/** A spread of random options, the same on every run. */
function* randomOptions(n: number): Generator<KolamOptions> {
  for (let s = 0; s < n; s++) {
    const r = prng(s + 99);
    yield {
      cols: 1 + Math.floor(r() * 11), rows: 1 + Math.floor(r() * 11), seed: s, density: r(),
      symmetry: SYMMETRIES[Math.floor(r() * 3)], grid: r() < 0.5 ? 'diamond' : 'square', passes: r() < 0.3 ? 0 : undefined,
    };
  }
}

describe('diamond grid', () => {
  it('has the traditional row counts', () => {
    expect(rowCounts(5, 5)).toEqual([1, 3, 5, 3, 1]);
    expect(rowCounts(7, 7)).toEqual([1, 3, 5, 7, 5, 3, 1]);
    expect(rowCounts(6, 6)).toEqual([2, 4, 6, 6, 4, 2]);
    expect(rowCounts(7, 3)).toEqual([3, 7, 3]);
  });

  it('draws every step round every dot exactly once and stays inside the diamond', () => {
    for (const o of randomOptions(300)) {
      const k = generateKolam({ ...o, grid: 'diamond', spacing: 2 });
      const steps = k.lengths.reduce((a, b) => a + b, 0) / Math.SQRT2;
      expect(Math.round(steps)).toBe(4 * k.dots.length);
      // Path vertices are step midpoints, each sqrt(0.5) from the dot it turns round.
      for (const m of k.loops.join('').matchAll(/([\d.]+) ([\d.]+)(?=[MLCZ])/g)) {
        expect(Math.min(...k.dots.map((d) => Math.hypot(d.x - +m[1], d.y - +m[2])))).toBeCloseTo(Math.SQRT1_2, 5);
      }
    }
  });

  it('leaves the square default and tiles alone', () => {
    const o = { cols: 6, rows: 6, seed: 'q' };
    expect(generateKolam({ ...o, grid: 'square' })).toEqual(generateKolam(o));
    expect(generateKolam({ ...o, wrap: true, grid: 'diamond' })).toEqual(generateKolam({ ...o, wrap: true }));
  });
});

describe('singleLine', () => {
  it('always gives one line, on every grid, symmetry and density', () => {
    for (const o of randomOptions(600)) {
      const k = generateKolam({ ...o, singleLine: true });
      expect(k.loops).toHaveLength(1);
      expect(k.singleLine).toBe(true);
      expect(Math.round(k.lengths[0] / (Math.SQRT2 * 12))).toBe(4 * k.dots.length);
    }
  });

  it('works on a seamless tile', () => {
    for (let s = 0; s < 20; s++) expect(generateKolam({ cols: 5, rows: 4, seed: s, wrap: true, singleLine: true }).lengths).toHaveLength(1);
  });

  it('is deterministic, and changes nothing when the kolam already is one line', () => {
    const o: KolamOptions = { cols: 5, rows: 5, seed: 'a', symmetry: 'd2' };
    expect(generateKolam(o).singleLine).toBe(true);
    expect(generateKolam({ ...o, singleLine: true })).toEqual(generateKolam(o));
    const d4: KolamOptions = { cols: 8, rows: 8, seed: 'a', symmetry: 'd4', singleLine: true };
    expect(generateKolam(d4)).toEqual(generateKolam(d4));
  });

  it('keeps two-way symmetry on odd grids', () => {
    for (const grid of ['square', 'diamond'] as KolamGrid[]) {
      for (const n of [5, 7, 9]) {
        for (let s = 0; s < 20; s++) expect(generateKolam({ cols: n, rows: n, seed: s, symmetry: 'd4', grid, singleLine: true }).symmetry).toBe('d2');
      }
    }
  });
});

describe('reported facts', () => {
  it('singleLine and symmetry describe the result', () => {
    const d4 = generateKolam({ cols: 7, rows: 7, seed: 'x', symmetry: 'd4' });
    expect(d4).toMatchObject({ cols: 7, rows: 7, grid: 'square', symmetry: 'd4', singleLine: d4.loops.length === 1 });
    expect(generateKolam({ cols: 7, rows: 7, seed: 'x', symmetry: 'none' }).symmetry).toBe('none');
    expect(generateKolam({ cols: 7, rows: 4, seed: 'x', symmetry: 'd4' }).symmetry).toBe('d2');
  });

  it('a 1x1 grid is a ring round one pulli', () => {
    const k = generateKolam({ cols: 1, rows: 1, seed: 'x' });
    expect(k.dots).toHaveLength(1);
    expect(k.loops).toHaveLength(1);
  });
});

describe('design codes', () => {
  it('round-trip the exact kolam', () => {
    for (const o of randomOptions(300)) {
      const k = generateKolam(o);
      const code = kolamCode(k);
      expect(code).toMatch(/^\d+x\d+d?-[\w-]*$/);
      expect(kolamFromCode(code)).toEqual(k);
    }
  });

  it('is locked: published codes must keep their meaning', () => {
    const k = generateKolam({ cols: 3, rows: 3, seed: 1 });
    const none = { ...k, mirrors: new Map<string, boolean>() };
    expect(kolamCode(none)).toBe('3x3-AA');
    expect(kolamCode({ ...none, mirrors: new Map([['2,1', true]]) })).toBe('3x3-gA');
    expect(kolamCode({ ...none, mirrors: new Map([['4,5', true]]) })).toBe('3x3-AB');
    expect(kolamCode({ ...none, grid: 'diamond' })).toBe('3x3d-A');
  });

  it('honours spacing and singleLine', () => {
    const k = generateKolam({ cols: 6, rows: 6, seed: 's', symmetry: 'd4' });
    expect(kolamFromCode(kolamCode(k), { spacing: 10 })!.width).toBe(60);
    expect(k.singleLine).toBe(false);
    expect(kolamFromCode(kolamCode(k), { singleLine: true })!.loops).toHaveLength(1);
  });

  it('returns null for anything that is not a code', () => {
    const bad = ['', 'x', '3x3', '3x3-', '3x3-A', '3x3-AAA', '3x3-A!', '0x3-AA', '03x3-AA', '3x3e-AA', '-3x3-AA', '3x3d-B', '999999999x999999999-AA'];
    for (const code of bad) expect(kolamFromCode(code), code).toBeNull();
  });

  it('refuses a seamless tile', () => {
    expect(() => kolamCode(kolamTile('t'))).toThrow(TypeError);
  });
});
