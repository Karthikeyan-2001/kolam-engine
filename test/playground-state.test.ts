import { describe, it, expect } from 'vitest';
import { generateKolam, kolamCode } from '../src/index';
import { DEFAULT_STATE, clampField, patchFromCode, stateFromQuery, queryFromState, tagFor, type PlaygroundState } from '../playground/state';

describe('playground state', () => {
  it('clampField limits typed numbers with the URL ranges', () => {
    expect(clampField('cols', 99)).toBe(40);
    expect(clampField('cols', 0)).toBe(1);
    expect(clampField('cols', 6.6)).toBe(7);
    expect(clampField('rows', 99)).toBe(40);
    expect(clampField('density', 2)).toBe(1);
    expect(clampField('period', 5)).toBe(1000);
  });

  it('round-trips through the URL', () => {
    const s: PlaygroundState = {
      seed: 'M-014 & co', cols: 9, rows: 4, grid: 'frame', thickness: 2, symmetry: 'd2', density: 0.2, singleLine: true, mirrors: null, line: 'double', palette: '#111, rgb(1, 2, 3)', fill: '#eee', draw: 'cycle', noDots: true,
      weight: 3.5, progress: 0.5, delay: 300, duration: 1800, period: 9000,
      color: '#112233', dot: '#aabbcc', bg: '#fefefe',
    };
    expect(stateFromQuery(queryFromState(s))).toEqual(s);
  });

  it('round-trips a hand-edited design, with the shape taken from its code', () => {
    const code = kolamCode(generateKolam({ cols: 6, rows: 4, seed: 1, grid: 'diamond' }));
    const s: PlaygroundState = { ...DEFAULT_STATE, ...patchFromCode(code)! };
    expect(s).toMatchObject({ mirrors: code, cols: 6, rows: 4, grid: 'diamond' });
    expect(queryFromState(s)).toBe(`mirrors=${code}`);
    expect(stateFromQuery(queryFromState(s))).toEqual(s);
    expect(stateFromQuery(`mirrors=${code}&cols=9&single=1`)).toEqual(s);
    expect(tagFor(s)).toContain(`mirrors="${code}"`);
    expect(tagFor(s)).not.toMatch(/seed=|cols=|rows=|grid=|single-line/);
  });

  it('keeps old links working: `line` is the colour, `style` the line style', () => {
    expect(stateFromQuery('line=112233&duration=1800')).toEqual({ ...DEFAULT_STATE, color: '#112233', duration: 1800 });
    expect(stateFromQuery('style=chalk').line).toBe('chalk');
    expect(stateFromQuery('style=zigzag&grid=hexagon')).toEqual(DEFAULT_STATE);
  });

  it('tag carries the new looks, escaped', () => {
    const tag = tagFor({ ...DEFAULT_STATE, grid: 'frame', thickness: 2, line: 'chalk', palette: 'red, "x"', fill: ' ', draw: 'hand' });
    expect(tag).toContain('grid="frame" thickness="2"');
    expect(tag).toContain('line="chalk" palette="red, &quot;x&quot;" draw="hand"');
    expect(tag).not.toMatch(/fill=|duration=/);
  });

  it('ignores a bad or oversized code', () => {
    expect(stateFromQuery('mirrors=nonsense')).toEqual(DEFAULT_STATE);
    expect(patchFromCode(kolamCode(generateKolam({ cols: 41, rows: 1, seed: 1 })))).toBeNull();
  });

  it('default state has an empty query', () => {
    expect(queryFromState(DEFAULT_STATE)).toBe('');
  });

  it('ignores bad query values', () => {
    expect(stateFromQuery('cols=abc&draw=spin&density=x')).toEqual(DEFAULT_STATE);
    expect(stateFromQuery('line=notacolour&symmetry=zz')).toEqual(DEFAULT_STATE);
  });

  it('tag shows only non-default attributes', () => {
    const tag = tagFor({ ...DEFAULT_STATE, seed: 'M-014', cols: 9, noDots: true, grid: 'diamond', singleLine: true });
    expect(tag).toContain('grid="diamond" single-line');
    expect(tag).toContain('seed="M-014"');
    expect(tag).toContain('cols="9"');
    expect(tag).toContain('no-dots');
    expect(tag).not.toContain('symmetry=');
    expect(tag).toContain('--kolam:');
    const esc = tagFor({ ...DEFAULT_STATE, seed: 'a"b<c' });
    expect(esc).toContain('seed="a&quot;b&lt;c"');
  });
});
