import { it, expect } from 'vitest';

it('importing the element entry in Node does nothing and does not throw', async () => {
  await expect(import('../src/element')).resolves.toBeDefined();
});
