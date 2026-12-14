import { describe, expect, it } from 'vitest';
import { generateKolam, hashSeed, kolamStrip, kolamTile } from '../src/index';

/** Vertices of a loop path (step midpoints) in output units, from its M / L / C commands. */
function vertices(d: string) {
  return [...d.matchAll(/([MLC])([^MLCZ]+)/g)].map((m) => {
    const n = m[2].trim().split(' ').map(Number);
    return { cmd: m[1], x: n[n.length - 2], y: n[n.length - 1] };
  });
}

describe('kolam engine', () => {
  it('is deterministic per seed', () => {
    const a = generateKolam({ cols: 7, rows: 7, seed: 'Meena & Arjun', symmetry: 'd4' });
    const b = generateKolam({ cols: 7, rows: 7, seed: 'Meena & Arjun', symmetry: 'd4' });
    const c = generateKolam({ cols: 7, rows: 7, seed: 'M-014', symmetry: 'd4' });
    expect(a.loops).toEqual(b.loops);
    expect(c.loops).not.toEqual(a.loops);
    expect(hashSeed('x')).toBe(hashSeed('x'));
  });

  it('closes every loop and never touches a pulli', () => {
    const spacing = 20, u = spacing / 2;
    const k = generateKolam({ cols: 6, rows: 4, seed: 42, spacing });
    for (const d of k.loops) {
      const v = vertices(d);
      expect(d.endsWith('Z')).toBe(true);
      expect(v.at(-1)).toMatchObject({ x: v[0].x, y: v[0].y });
      for (const p of v) {
        // Every vertex is a step midpoint: half-integer in half units, sqrt(0.5) half units from the nearest dot.
        const hx = p.x / u, hy = p.y / u;
        expect(Math.abs((hx % 1) - 0.5)).toBeLessThan(1e-6);
        expect(Math.abs((hy % 1) - 0.5)).toBeLessThan(1e-6);
        let nearest = Infinity;
        for (const dot of k.dots) nearest = Math.min(nearest, Math.hypot(dot.x - p.x, dot.y - p.y));
        expect(nearest).toBeCloseTo(Math.SQRT1_2 * u, 1);
      }
    }
  });

  it('draws every step of the grid exactly once', () => {
    const cols = 5, rows = 3;
    const k = generateKolam({ cols, rows, seed: 'booth-7', spacing: 2 });
    const steps = k.loops.reduce((n, d) => n + vertices(d).length - 1, 0);
    expect(steps).toBe(4 * cols * rows);
  });

  it('keeps d4 and d2 symmetry in the mirror layout', () => {
    const n = 7, W = 2 * n;
    const k = generateKolam({ cols: n, rows: n, seed: 'symmetry', symmetry: 'd4', density: 0.5 });
    for (const [key, m] of k.mirrors) {
      const [x, y] = key.split(',').map(Number);
      expect(k.mirrors.get(`${W - x},${y}`)).toBe(m);
      expect(k.mirrors.get(`${x},${W - y}`)).toBe(m);
      expect(k.mirrors.get(`${y},${x}`)).toBe(m);
    }
    const r = generateKolam({ cols: 6, rows: 3, seed: 'wide', symmetry: 'd2', density: 0.5 });
    for (const [key, m] of r.mirrors) {
      const [x, y] = key.split(',').map(Number);
      expect(r.mirrors.get(`${12 - x},${y}`)).toBe(m);
      expect(r.mirrors.get(`${x},${6 - y}`)).toBe(m);
    }
  });

  it('reaches a single line where the symmetry allows one', () => {
    // d2 on an odd grid always reaches one loop; full d4 keeps several interlaced loops (as many kolams do).
    for (const s of ['a', 'b', 'c', 'd', 'e']) expect(generateKolam({ cols: 5, rows: 5, seed: s, symmetry: 'd2' }).loops).toHaveLength(1);
    expect(generateKolam({ cols: 7, rows: 7, seed: 'x', symmetry: 'none' }).loops).toHaveLength(1);
  });

  it('builds seamless tiles and strips', () => {
    const t = kolamTile('varisai', 6, 22);
    expect(t.width).toBe(132);
    expect(t.loops).toHaveLength(1);
    // Every step of the torus is drawn, plus edge copies.
    expect(t.loops[0].match(/M/g)!.length).toBeGreaterThanOrEqual(4 * 36);
    const s = kolamStrip(9, 'divider');
    expect(s.height).toBe(14);
    expect(s.loops.length).toBeGreaterThan(0);
  });

  it('is fast enough to generate on the fly', () => {
    const t0 = performance.now();
    for (let i = 0; i < 10; i++) generateKolam({ cols: 11, rows: 11, seed: i, symmetry: 'd4' });
    expect((performance.now() - t0) / 10).toBeLessThan(25);
  });
});
