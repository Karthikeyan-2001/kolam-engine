// @vitest-environment happy-dom
import { it, expect } from 'vitest';
import { generateKolam } from '../src/index';

it('keeps properties set before definition', async () => {
  const el = document.createElement('kolam-art') as any;
  el.seed = 'early';
  document.body.appendChild(el);
  await import('../src/element');
  await Promise.resolve();
  const d = [...el.shadowRoot.querySelectorAll('path.kolam-line')].map((p: Element) => p.getAttribute('d'));
  expect(d).toEqual(generateKolam({ cols: 5, rows: 5, seed: 'early', symmetry: 'd4', density: 0.35 }).loops);
  expect(el.getAttribute('seed')).toBe('early');
});
