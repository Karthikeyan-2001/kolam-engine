import { describe, it, expect } from 'vitest';
import { DEFAULT_STATE, stateFromQuery, queryFromState, tagFor, type PlaygroundState } from '../playground/state';

describe('playground state', () => {
  it('round-trips through the URL', () => {
    const s: PlaygroundState = {
      seed: 'M-014 & co', cols: 9, rows: 4, symmetry: 'd2', density: 0.2, draw: 'cycle', noDots: true,
      weight: 3.5, progress: 0.5, delay: 300, duration: 1800, period: 9000,
      line: '#112233', dot: '#aabbcc', bg: '#fefefe',
    };
    expect(stateFromQuery(queryFromState(s))).toEqual(s);
  });

  it('default state has an empty query', () => {
    expect(queryFromState(DEFAULT_STATE)).toBe('');
  });

  it('ignores bad query values', () => {
    expect(stateFromQuery('cols=abc&draw=spin&density=x')).toEqual(DEFAULT_STATE);
    expect(stateFromQuery('line=notacolour&symmetry=zz')).toEqual(DEFAULT_STATE);
  });

  it('tag shows only non-default attributes', () => {
    const tag = tagFor({ ...DEFAULT_STATE, seed: 'M-014', cols: 9, noDots: true });
    expect(tag).toContain('seed="M-014"');
    expect(tag).toContain('cols="9"');
    expect(tag).toContain('no-dots');
    expect(tag).not.toContain('symmetry=');
    expect(tag).toContain('--kolam:');
    const esc = tagFor({ ...DEFAULT_STATE, seed: 'a"b<c' });
    expect(esc).toContain('seed="a&quot;b&lt;c"');
  });
});
