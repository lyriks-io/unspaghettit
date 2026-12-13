import { describe, expect, it } from 'vitest';
import type { StateDefinition } from '../entities/StateDefinition';
import { writePath, type StateSnapshot } from '../value-objects/StatePath';
import { mergeSnapshotWithDefaults, otherFeatureSeeder, seedOtherFeatureDefaults } from './StateSnapshot';

const decl = (path: string, defaultValue: unknown): StateDefinition =>
  ({ id: `sd-${path}`, path, type: 'string', defaultValue }) as unknown as StateDefinition;

/** What filling the defaults one write at a time gives. */
const oneByOne = (snapshot: StateSnapshot, defs: readonly StateDefinition[]): StateSnapshot => {
  let result = snapshot;
  for (const def of defs) {
    let cursor: unknown = result;
    for (const segment of String(def.path).split('.')) {
      cursor = cursor && typeof cursor === 'object' && !Array.isArray(cursor) ? (cursor as Record<string, unknown>)[segment] : undefined;
    }
    if (cursor === undefined) result = writePath(result, def.path, def.defaultValue as never);
  }
  return result;
};

describe('filling the missing defaults in one pass', () => {
  const defs = [
    decl('cart.total', 0),
    decl('cart.items', []),
    decl('session', { role: 'guest' }),
    decl('session.user.name', 'nobody'),
    decl('flag', null),
    decl('kept', 'default'),
    decl('primitive.below', 1)
  ];
  const given = { kept: 'mine', flag: null, primitive: 5, cart: { total: 3 } } as unknown as StateSnapshot;

  it('gives what writing them one by one gives, and never changes the snapshot it was given', () => {
    const before = JSON.stringify(given);
    expect(mergeSnapshotWithDefaults(given, defs)).toEqual(oneByOne(given, defs));
    expect(JSON.stringify(given)).toBe(before);
  });

  it('gives the snapshot back as is when nothing is missing', () => {
    const full = mergeSnapshotWithDefaults(given, defs);
    expect(mergeSnapshotWithDefaults(full, defs)).toBe(full);
  });

  it('seeds the other features without touching the paths the feature declares itself', () => {
    const seeded = seedOtherFeatureDefaults({} as StateSnapshot, [decl('kept', 'own')], defs);
    expect(seeded).toEqual(oneByOne({} as StateSnapshot, defs.filter((d) => d.path !== 'kept')));
  });
});

describe('seeding many snapshots with the same other features', () => {
  const others = [
    decl('cart.total', 0),
    decl('cart.items', []),
    decl('session', { role: 'guest' }),
    decl('session.user.name', 'nobody'),
    decl('flag', null),
    decl('kept', 'default'),
    decl('primitive.below', 1)
  ];
  const own = [decl('kept', 'own'), decl('cart.total', 0)];
  const seed = otherFeatureSeeder(own, others);
  const snapshots = [
    {},
    { kept: 'mine', flag: null, primitive: 5, cart: { total: 3 } },
    { session: null },
    { session: { user: 'someone' }, cart: { items: ['a'] } },
    { primitive: { below: 2 }, elsewhere: { deep: true } },
    { cart: [1, 2], flag: 'set' }
  ] as unknown as StateSnapshot[];

  it('gives each snapshot what seeding it alone gives, its keys in the same order', () => {
    for (const snapshot of snapshots) {
      const alone = seedOtherFeatureDefaults(snapshot, own, others);
      expect(seed(snapshot)).toEqual(alone);
      expect(JSON.stringify(seed(snapshot))).toBe(JSON.stringify(alone));
    }
  });

  it('never changes a snapshot it was given, nor what another snapshot gets', () => {
    const given = snapshots.map((snapshot) => JSON.stringify(snapshot));
    const first = snapshots.map((snapshot) => JSON.stringify(seed(snapshot)));
    expect(snapshots.map((snapshot) => JSON.stringify(seed(snapshot)))).toEqual(first);
    expect(snapshots.map((snapshot) => JSON.stringify(snapshot))).toEqual(given);
  });

  it('gives the snapshot back as is when nothing is missing', () => {
    const full = seed(snapshots[1] as StateSnapshot);
    expect(seed(full)).toBe(full);
    expect(otherFeatureSeeder(others, others)(snapshots[1] as StateSnapshot)).toBe(snapshots[1]);
  });
});
