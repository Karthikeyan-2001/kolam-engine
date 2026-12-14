import { it, expect } from 'vitest';

it('importing the element entry in Node does nothing and does not throw', async () => {
  expect(typeof (globalThis as any).customElements).toBe('undefined');
  const mod = await import('../src/element');
  expect(typeof mod.KolamArt).toBe('function');
  expect(typeof (globalThis as any).customElements).toBe('undefined');
});
