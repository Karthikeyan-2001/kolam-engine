import { describe, expect, it } from 'vitest';
import { runCli } from '../src/cli-run';
import { generateKolam, kolamCode } from '../src/index';

const run = (...argv: string[]) => runCli(argv, '9.9.9');

describe('command line', () => {
  it('prints an SVG of the seed', () => {
    const { code, out } = run('--seed', 'Meena & Arjun', '--cols', '7');
    expect(code).toBe(0);
    expect(out).toMatch(/^<svg [^]*<\/svg>\n$/);
    expect(out).toContain(generateKolam({ cols: 7, rows: 7, seed: 'Meena & Arjun', symmetry: 'd4' }).loops[0]);
  });

  it('passes on every option', () => {
    const { out } = run('-s', 'x', '-c', '5', '-r', '4', '-g', 'staggered', '-l', 'double', '--single-line', '-f', 'json');
    expect(JSON.parse(out!)).toMatchObject({ cols: 5, rows: 4, grid: 'staggered', line: 'double', singleLine: true, loops: { length: 1 } });
    expect(run('--code', '3x3-gA', '-f', 'code').out).toBe('3x3-gA\n');
    expect(run('-g', 'frame', '--thickness', '2', '-f', 'code').out).toBe(`${kolamCode(generateKolam({ cols: 7, rows: 7, seed: 'kolam', symmetry: 'd4', grid: 'frame', thickness: 2 }))}\n`);
    const colours = run('-c', '3', '--palette', 'red,rgb(1, 2, 3)', '--fill', 'pink', '--no-dots').out!;
    expect(colours).toContain('stroke="rgb(1, 2, 3)"');
    expect(colours).toContain('fill="pink"');
    expect(colours).not.toContain('<circle');
    expect(run('-f', 'sheet', '--paper', 'letter', '--title', 'Hi').out).toContain('>Hi</text>');
    expect(run('-f', 'plot', '--width', '80').out).toContain('width="80mm"');
    expect(run('-o', 'k.svg').file).toBe('k.svg');
  });

  it('help and version', () => {
    expect(run('--help').out).toContain('--single-line');
    expect(run('-v').out).toBe('9.9.9\n');
  });

  it('explains bad options and exits with 2', () => {
    for (const bad of [['--cols', 'x'], ['--cols', '0'], ['--grid', 'hexagon'], ['--code', 'nope'], ['--nope'], ['stray']]) {
      const { code, out, err } = run(...bad);
      expect(code, bad.join(' ')).toBe(2);
      expect(out).toBeUndefined();
      expect(err).toContain('--help');
    }
  });
});
