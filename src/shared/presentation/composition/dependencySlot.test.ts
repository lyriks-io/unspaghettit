import { describe, expect, it } from 'vitest';
import { createDependencySlot } from './dependencySlot';

describe('createDependencySlot', () => {
  it('resolves through what the root filled it with', async () => {
    const slot = createDependencySlot<{ answer: number }>();
    slot.fill(async () => ({ answer: 42 }));
    await expect(slot.get()).resolves.toEqual({ answer: 42 });
  });

  it('lets a read made before the root filled it wait for the fill', async () => {
    const slot = createDependencySlot<string>();
    const early = slot.get();
    slot.fill(async () => 'wired');
    await expect(early).resolves.toBe('wired');
  });

  it('uses the latest fill for later reads', async () => {
    const slot = createDependencySlot<string>();
    slot.fill(async () => 'first');
    slot.fill(async () => 'second');
    await expect(slot.get()).resolves.toBe('second');
  });
});
