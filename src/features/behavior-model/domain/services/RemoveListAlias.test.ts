import { describe, expect, it } from 'vitest';
import type { Effect } from '../value-objects/Effect';
import { validationFeature } from './DisabledElements.fixture';
import { normalizeFeatureExpressions } from './FeatureExpressionNormalizer';
import { validateElementShapes } from './validation/elementShape';
import { applyEffect, initialApplication } from './EffectApplier';

const normalized = (selector: Record<string, unknown>) => {
  const feature = validationFeature();
  const surface = feature.surfaces[0]!;
  const action = surface.actions[0]!;
  const next = normalizeFeatureExpressions({ ...feature, surfaces: [{ ...surface, actions: [{ ...action, effects: [{ id: 'rm', type: 'remove_from_list', path: 'tags', description: 'Remove matching tags.', ...selector } as unknown as Effect] }] }] });
  return { feature: next, effect: next.surfaces[0]!.actions[0]!.effects[0]! };
};

describe('remove_from_list item alias (EVO-128)', () => {
  it.each(['x', 0, false, null])('removes %j by item with the same result as value', (item) => {
    const alias = normalized({ item }).effect;
    const original = normalized({ value: item }).effect;
    const start = () => initialApplication({ tags: [item, 'keep', item] });
    expect(applyEffect(start(), alias).snapshot).toEqual({ tags: ['keep'] });
    expect(applyEffect(start(), alias).snapshot).toEqual(applyEffect(start(), original).snapshot);
    expect(alias).not.toHaveProperty('item');
  });
  it('resolves parameter expressions through the same canonical slot', () => {
    const { effect } = normalized({ item: { kind: 'param', name: 'tag' } });
    expect(applyEffect(initialApplication({ tags: ['x', 'y'] }), effect, { tag: 'x' }).snapshot).toEqual({ tags: ['y'] });
  });
  it('canonicalizes identical aliases, including objects with different key order', () => {
    const { effect } = normalized({ item: { b: 2, a: 1 }, value: { a: 1, b: 2 } });
    expect(effect).not.toHaveProperty('item');
    expect(applyEffect(initialApplication({ tags: [{ a: 1, b: 2 }, 'keep'] }), effect).snapshot).toEqual({ tags: ['keep'] });
  });
  it('refuses conflicting aliases and missing selectors during validation', () => {
    expect(validateElementShapes(normalized({ item: 'x', value: 'y' }).feature).join(' ')).toMatch(/item conflicts with value/);
    expect(validateElementShapes(normalized({}).feature).join(' ')).toMatch(/requires a selector.*value.*item.*where/);
  });
  it('keeps the existing where selector and does not require scalar operands with it', () => {
    const { feature, effect } = normalized({ where: { field: 'id', equals: 'x' } });
    expect(validateElementShapes(feature).filter(e => /remove_from_list/.test(e))).toEqual([]);
    expect(applyEffect(initialApplication({ tags: [{ id: 'x' }, { id: 'y' }] }), effect).snapshot).toEqual({ tags: [{ id: 'y' }] });
  });
});
