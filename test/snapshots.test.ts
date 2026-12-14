import { describe, expect, it } from 'vitest';
import { generateKolam, kolamStrip, kolamSvg, kolamTile, type Kolam, type KolamOptions } from '../src/index';

/** Everything a kolam draws, minus `mirrors` (a Map). */
function shape(k: Kolam) {
  const { width, height, dots, loops, lengths } = k;
  return { width, height, dots, loops, lengths };
}

/** Varisai's defaults: symmetry d4, density 0.35. */
function varisai(seed: string, cols: number, rows = cols) {
  return generateKolam({ cols, rows, seed, symmetry: 'd4', density: 0.35 });
}

describe('golden snapshots of 0.1.0 output', () => {
  const cases: [string, KolamOptions][] = [
    ['d4 7x7', { cols: 7, rows: 7, seed: 'Meena & Arjun', symmetry: 'd4' }],
    ['d2 6x3', { cols: 6, rows: 3, seed: 'wide', symmetry: 'd2' }],
    ['none 7x7', { cols: 7, rows: 7, seed: 'x', symmetry: 'none' }],
    ['density 0.12', { cols: 5, rows: 5, seed: 'density', density: 0.12 }],
    ['density 0.6', { cols: 5, rows: 5, seed: 'density', density: 0.6 }],
  ];
  for (const [name, options] of cases) {
    it(`generateKolam ${name}`, () => {
      expect(shape(generateKolam(options))).toMatchSnapshot();
    });
  }

  describe('Varisai seeds and sizes', () => {
    const varisaiCases: [string, number][] = [
      ['Akash & Sridevi', 5],
      ['Akash & Sridevi', 6],
      ['Akash & Sridevi', 7],
      ['Akash & Sridevi', 13],
      ['booth-7', 4],
      ['booth-7', 7],
      ['line-7', 3],
      ['M-014', 9],
      ['family-pass', 7],
      ['loading', 3],
    ];
    for (const [seed, cols] of varisaiCases) {
      it(`${seed} at ${cols}`, () => {
        expect(shape(varisai(seed, cols))).toMatchSnapshot();
      });
    }

    it('divider varisai 7x1 d2', () => {
      const k = generateKolam({ cols: 7, rows: 1, seed: 'varisai', symmetry: 'd2', density: 0.12 });
      expect(shape(k)).toMatchSnapshot();
    });
  });

  it('kolamTile', () => {
    expect(shape(kolamTile('varisai', 6, 22))).toMatchSnapshot();
  });

  it('kolamStrip', () => {
    expect(shape(kolamStrip(9, 'divider'))).toMatchSnapshot();
  });

  it('kolamSvg', () => {
    const svg = kolamSvg(generateKolam({ cols: 3, rows: 3, seed: 'svg' }), '#123456', 2, 1.5);
    expect(svg).toMatchSnapshot();
  });
});
