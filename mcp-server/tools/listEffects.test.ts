import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { fixedClock } from '../../src/shared/domain/Clock';
import { InMemoryFeatureRepository } from '../../src/features/behavior-model/infrastructure/persistence/InMemoryFeatureRepository';
import { validateElementShapes } from '../../src/features/behavior-model/domain/services/validation/elementShape';
import { normalizeFeatureExpressions } from '../../src/features/behavior-model/domain/services/FeatureExpressionNormalizer';
import { applyEffect, initialApplication } from '../../src/features/behavior-model/domain/services/EffectApplier';
import type { Effect } from '../../src/features/behavior-model/domain/value-objects/Effect';
import type { Feature } from '../../src/features/behavior-model/domain/entities/Feature';
import { validationFeature } from '../../src/features/behavior-model/domain/services/DisabledElements.fixture';
import { OPERATIONS_REFERENCE } from '../resources/operations';
import { buildServer } from '../server';

/**
 * EVO-128: remove_from_list reads `item` as an alias of `value`, through the
 * real MCP tools (apply_batch, simulate_steps, run_all_scenarios), refuses a
 * removal without a selector or with two conflicting operands before anything
 * is saved, and the operations reference shows the three list effects.
 */

let nextId = 0;

const setup = async () => {
  nextId = 0;
  const repo = new InMemoryFeatureRepository();
  const server = buildServer(repo, {
    ids: () => `guid-${nextId++}`,
    clock: fixedClock('2026-12-09T00:00:00.000Z')
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  const call = async (name: string, args: Record<string, unknown>) => client.callTool({ name, arguments: args });
  return { client, server, repo, call };
};

const rawText = (r: unknown): string => {
  const content = (r as { content?: readonly { type: string; text: string }[] }).content;
  return content?.[0]?.text ?? '';
};
const parse = <T = Record<string, unknown>>(r: unknown): T => JSON.parse(rawText(r)) as T;

type Harness = Awaited<ReturnType<typeof setup>>;

/** A cart holding tags, and one action that removes the tag it is given. */
const cart = async ({ call }: Harness, removal: Record<string, unknown>) => {
  const created = parse<{ id: string }>(await call('create_feature', { name: 'Cart', description: 'A cart of tags.' }));
  const result = await call('apply_batch', {
    featureId: created.id,
    operations: [
      { kind: 'add_surface', ref: 's', name: 'Cart', type: 'screen', description: 'The cart.' },
      { kind: 'add_state_definition', surfaceRef: 's', path: 'tags', type: 'array', defaultValue: ['old', 'keep'], description: 'The tags.' },
      { kind: 'add_action', ref: 'rm', surfaceRef: 's', name: 'Remove tag', intent: 'remove a tag', description: 'Removes a tag.' },
      { kind: 'add_parameter', surfaceRef: 's', actionRef: 'rm', name: 'tag', type: 'string', required: true, description: 'The tag to remove.' },
      { kind: 'add_effect', surfaceRef: 's', actionRef: 'rm', effect: { type: 'remove_from_list', path: 'tags', description: 'Remove the tag.', ...removal } },
      { kind: 'add_action', ref: 'add', surfaceRef: 's', name: 'Add tag', intent: 'add a tag', description: 'Adds a tag.' },
      { kind: 'add_effect', surfaceRef: 's', actionRef: 'add', effect: { type: 'append_to_list', path: 'tags', item: 'new', description: 'Add a tag.' } },
      {
        kind: 'add_scenario',
        surfaceRef: 's',
        actionRef: 'rm',
        name: 'Removes the old tag',
        description: 'The old tag leaves the cart.',
        parameterOverrides: [{ parameterName: 'tag', value: 'old' }],
        expectedStatus: 'success',
        expectedAssertions: [{ path: 'tags', operator: 'equals', value: ['keep'], description: 'Only keep is left.' }]
      }
    ]
  });
  return { featureId: created.id, result };
};

const tagsAfterRemoval = async (h: Harness, removal: Record<string, unknown>) => {
  const { featureId, result } = await cart(h, removal);
  expect(parse<{ ok: boolean }>(result).ok).toBe(true);
  const refs = parse<{ refs: Record<string, string> }>(result).refs;
  const walk = parse<{ steps: { status: string; changes: unknown[] }[]; finalState: Record<string, unknown> }>(
    await h.call('simulate_steps', { featureId, steps: [{ actionId: refs.rm, parameters: { tag: 'old' } }] })
  );
  const scenarios = parse<{ total: number; passed: number }>(await h.call('run_all_scenarios', { featureId }));
  return { walk, scenarios };
};

describe('remove_from_list through the MCP tools (EVO-128)', () => {
  it('removes the same value with item as with value, in simulation and in scenarios [criterion:ac-leaf-9058b9e7-9313-44aa-a49c-83ff75436f90]', async () => {
    const h = await setup();
    const byItem = await tagsAfterRemoval(h, { item: { kind: 'param', name: 'tag' } });
    const byValue = await tagsAfterRemoval(h, { value: { kind: 'param', name: 'tag' } });
    expect(byItem.walk.steps[0]?.status).toBe('success');
    expect(byItem.walk.finalState).toEqual({ tags: ['keep'] });
    expect(byItem.walk.steps[0]?.changes).toEqual([{ path: 'tags', before: ['old', 'keep'], after: ['keep'] }]);
    expect(byItem.walk.finalState).toEqual(byValue.walk.finalState);
    expect(byItem.walk.steps[0]?.changes).toEqual(byValue.walk.steps[0]?.changes);
    expect(byItem.scenarios.total).toBe(1);
    expect(byItem.scenarios.passed).toBe(1);
    expect(byValue.scenarios.passed).toBe(1);
    await h.server.close();
  });

  it('refuses a removal with neither operand, names value, item and where, and saves nothing [criterion:ac-leaf-1eb6c397-7053-49b1-9ab3-1c3dea708c54]', async () => {
    const h = await setup();
    const { featureId, result } = await cart(h, {});
    expect(rawText(result)).toMatch(/remove_from_list requires a selector: value \(or item alias\), or where \{field, equals\}/);
    const stored = await h.repo.get(featureId as never);
    expect(stored?.surfaces ?? []).toEqual([]);
    await h.server.close();
  });

  it('refuses two conflicting operands for the whole batch; append and value removal keep their behaviour [criterion:ac-leaf-725d5c87-3f1b-473e-9171-067333b6615a]', async () => {
    const h = await setup();
    const { featureId, result } = await cart(h, { item: 'old', value: 'keep' });
    expect(rawText(result)).toMatch(/remove_from_list item conflicts with value/);
    const stored = await h.repo.get(featureId as never);
    expect(stored?.surfaces ?? []).toEqual([]);

    const valid = await cart(h, { value: { kind: 'param', name: 'tag' } });
    const refs = parse<{ refs: Record<string, string> }>(valid.result).refs;
    const walk = parse<{ steps: { status: string; changes: unknown[] }[]; finalState: Record<string, unknown> }>(
      await h.call('simulate_steps', { featureId: valid.featureId, steps: [{ actionId: refs.add }, { actionId: refs.rm, parameters: { tag: 'old' } }] })
    );
    expect(walk.steps.map((s) => s.status)).toEqual(['success', 'success']);
    expect(walk.steps[0]?.changes).toEqual([{ path: 'tags', before: ['old', 'keep'], after: ['old', 'keep', 'new'] }]);
    expect(walk.finalState).toEqual({ tags: ['keep', 'new'] });
    await h.server.close();
  });
});

describe('the operations reference documents the list effects (EVO-128)', () => {
  /** The example objects the reference line gives, parsed as they are written. */
  const examples = (): Effect[] => {
    const line = OPERATIONS_REFERENCE.split('\n').find((l) => l.startsWith('Collection effects:'));
    expect(line).toBeDefined();
    const objects = [...line!.matchAll(/(append_to_list|remove_from_list|update_list_item) (\{.*?\})(?=;| \(|\. )/g)];
    return objects.map(([, type, body]) => {
      const json = body!.replace(/([{,])(\w+):/g, '$1"$2":');
      return { id: `ex-${type}`, type, ...(JSON.parse(json) as object) } as unknown as Effect;
    });
  };

  it('shows append_to_list, remove_from_list and update_list_item with examples that validate and apply [criterion:ac-leaf-e0091f01-9ade-4b9d-ac1f-e779f038ca0d]', async () => {
    const list = examples();
    expect(list.map((e) => e.type).sort()).toEqual(['append_to_list', 'remove_from_list', 'remove_from_list', 'update_list_item']);
    const base = validationFeature();
    const surface = base.surfaces[0]!;
    const action = surface.actions[0]!;
    const feature: Feature = normalizeFeatureExpressions({ ...base, surfaces: [{ ...surface, actions: [{ ...action, effects: list }] }] });
    expect(validateElementShapes(feature).filter((e) => /list|remove|update_list_item|append/.test(e))).toEqual([]);
    let app = initialApplication({ cart: { tags: ['old'], lines: [{ id: 'old', qty: 1 }, { id: 'keep', qty: 1 }] } } as never);
    for (const effect of feature.surfaces[0]!.actions[0]!.effects) app = applyEffect(app, effect);
    expect(JSON.stringify(app.snapshot)).not.toContain('"old"');

    const h = await setup();
    const read = await h.client.readResource({ uri: 'unspa://operations' });
    expect(JSON.stringify(read)).toContain('remove_from_list {path:\\"cart.tags\\",value:\\"old\\"');
    await h.server.close();
  });
});
