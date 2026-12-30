import { describe, expect, it } from 'vitest';
import { generateKolam, kolamCells, kolamCode, kolamFromCode, kolamNodes, kolamPlot, kolamSheet, kolamStrokes, kolamTile, prng, type Kolam, type KolamGrid, type KolamLine, type KolamSymmetry } from '../src/index';
import { makePdf } from '../playground/pdf';
import { runCli } from '../src/cli-run';

/** Points all along a path. */
function walk(d: string): [number, number][] {
  const out: [number, number][] = [];
  let x = 0, y = 0;
  for (const [, cmd, args] of d.matchAll(/([MLC])([^MLCZ]+)/g)) {
    const n = args.trim().split(/\s+/).map(Number), [ex, ey] = n.slice(-2);
    if (cmd === 'M') out.push([ex, ey]);
    else {
      const c = cmd === 'C' ? n : [x + (ex - x) / 3, y + (ey - y) / 3, x + (2 * (ex - x)) / 3, y + (2 * (ey - y)) / 3, ex, ey];
      for (let i = 1; i <= 12; i++) {
        const t = i / 12, r = 1 - t;
        const at = (a: number, j: number) => r * r * r * a + 3 * r * r * t * c[j] + 3 * r * t * t * c[j + 2] + t * t * t * c[j + 4];
        out.push([at(x, 0), at(y, 1)]);
      }
    }
    x = ex; y = ey;
  }
  if (d.endsWith('Z')) out.push(out[0]);
  return out;
}
const lengthOf = (p: [number, number][]) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);

const GRIDS: KolamGrid[] = ['square', 'diamond', 'staggered', 'frame', 'circle', 'cross', 'star', 'heart', 'hexagon', 'triangle'];
function* some(n: number): Generator<Kolam> {
  for (let s = 0; s < n; s++) {
    const r = prng(s + 3);
    yield generateKolam({
      cols: 1 + Math.floor(r() * 9), rows: 1 + Math.floor(r() * 9), seed: s, density: r(), grid: GRIDS[s % 10], singleLine: r() < 0.4, spacing: [24, 10, 60][s % 3],
      symmetry: (['d4', 'd2', 'none', 'r4'] as KolamSymmetry[])[Math.floor(r() * 4)], line: (['round', 'pointed'] as KolamLine[])[s % 2], rounded: s % 3 === 0,
    });
  }
}

describe('kolamStrokes', () => {
  it('draws every loop once, each stroke ending where the next begins', () => {
    for (const k of some(200)) {
      const strokes = kolamStrokes(k), u = k.spacing / 24;
      expect(new Set(strokes.map((s) => s.loop)).size).toBe(k.loops.length);
      k.loops.forEach((loop, l) => {
        const own = strokes.filter((s) => s.loop === l).map((s) => walk(s.d));
        const total = own.reduce((sum, p) => sum + lengthOf(p), 0), whole = lengthOf(walk(loop));
        expect(Math.abs(total - whole) / whole).toBeLessThan(0.01);
        own.forEach((p, i) => {
          const next = own[(i + 1) % own.length][0], end = p[p.length - 1];
          expect(Math.hypot(end[0] - next[0], end[1] - next[1])).toBeLessThan(0.1 * u + 0.05);
        });
      });
    }
  });

  it('points every arrow along its stroke, clear of the crossings and in order', () => {
    for (const k of some(200)) {
      const u = k.spacing / 24, open = kolamNodes(k).filter((n) => !k.mirrors.get(n.key));
      for (const s of kolamStrokes(k)) {
        expect(s.arrows.length).toBeGreaterThan(0);
        const line = walk(s.d);
        let last = -1;
        for (const a of s.arrows) {
          const far = line.map((p) => Math.hypot(p[0] - a.x, p[1] - a.y));
          // Lines pass a place once in each direction at most, so look for the nearest stretch going the arrow's way.
          let at = -1;
          for (let i = 1; i < line.length; i++) {
            const way = (Math.atan2(line[i][1] - line[i - 1][1], line[i][0] - line[i - 1][0]) * 180) / Math.PI;
            if (Math.abs(((way - a.angle + 540) % 360) - 180) < 40 && (at < 0 || far[i] < far[at])) at = i;
          }
          expect(at).toBeGreaterThan(0);
          expect(far[at]).toBeLessThan(2 * u);
          expect(at).toBeGreaterThan(last);
          last = at;
          for (const n of open) expect(Math.hypot(n.x - a.x, n.y - a.y)).toBeGreaterThan(4 * u);
        }
      }
    }
  });

  it('splits long lines only, and is the same every time', () => {
    const k = generateKolam({ cols: 7, rows: 7, seed: 'a', singleLine: true });
    expect(kolamStrokes(k).length).toBeGreaterThan(2);
    expect(kolamStrokes(k, { reach: 1000 })).toHaveLength(1);
    expect(kolamStrokes(k)).toEqual(kolamStrokes(k));
    expect(kolamStrokes(generateKolam({ cols: 1, rows: 1, seed: 1 }))).toHaveLength(1);
    expect(() => kolamStrokes(kolamTile('t'))).toThrow(TypeError);
  });
});

describe('rounded', () => {
  const o = { cols: 7, rows: 7, seed: 'Meena', symmetry: 'd4', density: 0.6 } as const;
  it('changes the curves and nothing else', () => {
    const plain = generateKolam(o), round = generateKolam({ ...o, rounded: true });
    expect(plain.rounded).toBe(false);
    expect(round.mirrors).toEqual(plain.mirrors);
    expect({ ...round, loops: 0, strands: 0, rounded: 0 }).toEqual({ ...plain, loops: 0, strands: 0, rounded: 0 });
    expect(round.loops).not.toEqual(plain.loops);
    expect(kolamFromCode(kolamCode(round), { rounded: true })!.loops).toEqual(round.loops);
  });
  it('draws a dot on its own as a circle, on every page too', () => {
    const k = generateKolam({ cols: 1, rows: 1, seed: 1, rounded: true }), r = 12 * Math.SQRT1_2;
    const cell = kolamCells(k)[0].d, plot = /<path d="([^"]+)"/.exec(kolamPlot(k, { width: 24 }))![1];
    for (const d of [k.loops[0], cell, plot, kolamStrokes(k)[0].d]) for (const [x, y] of walk(d)) expect(Math.abs(Math.hypot(x - 12, y - 12) - r)).toBeLessThan(0.02);
    expect(kolamSheet(k)).toContain(kolamStrokes(k)[0].d);
  });
  it('leaves pointed turns alone, and works on the command line', () => {
    expect(generateKolam({ ...o, line: 'pointed', rounded: true }).loops).toEqual(generateKolam({ ...o, line: 'pointed' }).loops);
    expect(runCli(['--rounded'], '0').out).not.toBe(runCli([], '0').out);
  });
});

describe('the page to trace', () => {
  const k = generateKolam({ cols: 7, rows: 7, seed: 'a', symmetry: 'd4' });
  it('numbers the strokes and points the way', () => {
    const svg = kolamSheet(k), n = kolamStrokes(k).length;
    expect(svg.match(/font-weight="bold"/g)).toHaveLength(n);
    expect(svg).toContain(`>${n}</text>`);
    expect(svg.match(/rotate\(/g)).toHaveLength(kolamStrokes(k).reduce((s, x) => s + x.arrows.length, 0));
    expect(svg).not.toMatch(/NaN|undefined/);
  });
  it('arrows can be left out, on the command line too', () => {
    for (const svg of [kolamSheet(k, { arrows: false }), kolamSheet(k, { guide: false }), runCli(['-f', 'sheet', '--no-arrows'], '0').out!]) expect(svg).not.toContain('rotate(');
    expect(runCli(['-f', 'sheet'], '0').out).toContain('rotate(');
  });
  it('still works for a tile, which has no strokes', () => expect(kolamSheet(kolamTile('t'))).not.toContain('rotate('));
});

it('makePdf points at every object', () => {
  const jpeg = new Uint8Array([255, 216, 0, 200, 255, 217]);
  const pdf = makePdf([1, 2].map(() => ({ jpeg, pixels: [4, 6], size: [210, 297] })));
  const text = Buffer.from(pdf).toString('latin1');
  const table = Number(/startxref\n(\d+)/.exec(text)![1]);
  expect(text.slice(table, table + 4)).toBe('xref');
  const rows = [...text.slice(table).matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]));
  expect(rows).toHaveLength(8);
  rows.forEach((at, i) => expect(text.slice(at).startsWith(`${i + 1} 0 obj`)).toBe(true));
  expect(text.match(/MediaBox \[0 0 595\.28 841\.89\]/g)).toHaveLength(2);
});
