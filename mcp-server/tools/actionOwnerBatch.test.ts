import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { fixedClock } from '../../src/shared/domain/Clock';
import type { Feature } from '../../src/features/behavior-model/domain/entities/Feature';
import { InMemoryFeatureRepository } from '../../src/features/behavior-model/infrastructure/persistence/InMemoryFeatureRepository';
import { asFeatureId, asSurfaceId } from '../../src/features/behavior-model/domain/value-objects/ids';
import { VALIDATION, validationFeature } from '../../src/features/behavior-model/domain/services/DisabledElements.fixture';
import { buildServer } from '../server';

/**
 * EVO-132: an operation that adds to an action (a rule, a parameter, an
 * effect...) finds the action's surface by itself through apply_batch; an
 * explicit surface still constrains the lookup, and an unknown, ambiguous or
 * mismatched action refuses the whole batch.
 */

const setup = async (feature: Feature = validationFeature()) => {
  const repo = new InMemoryFeatureRepository();
  await repo.save(feature);
  let n = 0;
  const server = buildServer(repo, { ids: () => `id-${n++}`, clock: fixedClock('2026-12-09T00:00:00.000Z') });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  const batch = (operations: Record<string, unknown>[]) =>
    client.callTool({ name: 'apply_batch', arguments: { featureId: VALIDATION.feature, operations } });
  const read = async () => (await repo.get(asFeatureId(VALIDATION.feature)))!;
  return { server, batch, read };
};

const rawText = (r: unknown): string => {
  const content = (r as { content?: readonly { type: string; text: string }[] }).content;
  return content?.[0]?.text ?? '';
};
const errored = (r: unknown): boolean => (r as { isError?: boolean }).isError === true;
const actionOf = (f: Feature, id: string) => f.surfaces.flatMap((s) => s.actions).find((a) => String(a.id) === id)!;

const effect = { type: 'show_message', message: 'Saved', description: 'Saved.' };
const rule = {
  category: 'permissions',
  condition: { left: 'session.role', operator: 'equals', right: 'viewer' },
  effect: { type: 'block_action', reason: 'Read only.', description: 'Refuses a viewer.' },
  description: 'A viewer never validates.'
};

describe('action-held additions find their surface through apply_batch (EVO-132)', () => {
  it('adds a rule, a parameter and an effect by actionId alone [criterion:ac-leaf-6846e5df-5d16-4c73-9efd-6d1155c22c71]', async () => {
    const { server, batch, read } = await setup();
    const result = await batch([
      { kind: 'add_action_rule', actionId: VALIDATION.validate, rule },
      { kind: 'add_parameter', actionId: VALIDATION.validate, name: 'note', type: 'string', required: false, description: 'Note.' },
      { kind: 'add_effect', actionId: VALIDATION.validate, effect }
    ]);
    expect(errored(result)).toBe(false);
    const action = actionOf(await read(), VALIDATION.validate);
    expect(action.rules.at(-1)?.description).toBe('A viewer never validates.');
    expect(action.parameters.at(-1)?.name).toBe('note');
    expect(action.effects.at(-1)?.type).toBe('show_message');
    await server.close();
  });

  it('resolves an actionRef minted earlier in the same batch [criterion:ac-leaf-ba7e9f2c-4b2d-4ac6-b040-d637e7d55757]', async () => {
    const { server, batch, read } = await setup();
    const result = await batch([
      { kind: 'add_action', ref: 'a', surfaceId: VALIDATION.surface, name: 'Archive', intent: 'Archive the element.' },
      { kind: 'add_parameter', actionRef: 'a', name: 'why', type: 'string', required: false, description: 'Why.' },
      { kind: 'add_action_rule', actionRef: 'a', rule },
      { kind: 'add_effect', actionRef: 'a', effect }
    ]);
    expect(errored(result)).toBe(false);
    const action = (await read()).surfaces[0]!.actions.find((a) => a.name === 'Archive')!;
    expect(action.parameters.map((p) => p.name)).toEqual(['why']);
    expect(action.rules.map((r) => r.description)).toEqual(['A viewer never validates.']);
    expect(action.effects.map((e) => e.type)).toEqual(['show_message']);
    await server.close();
  });

  it('refuses a mismatched surface, an unknown action and an ambiguous one, saving no part of the batch [criterion:ac-leaf-0e11ce7a-8dc4-4860-aedb-a5aed4ea1d3a]', async () => {
    const { server, batch, read } = await setup();
    const before = JSON.stringify(await read());
    const mismatched = await batch([
      { kind: 'add_surface', ref: 'other', name: 'Other', type: 'screen', description: 'Another screen.' },
      { kind: 'add_effect', surfaceRef: 'other', actionId: VALIDATION.validate, effect }
    ]);
    expect(errored(mismatched)).toBe(true);
    const unknown = await batch([
      { kind: 'add_parameter', actionId: VALIDATION.validate, name: 'kept?', type: 'string', required: false, description: 'Not kept.' },
      { kind: 'add_effect', actionId: 'act-missing', effect }
    ]);
    expect(errored(unknown)).toBe(true);
    expect(rawText(unknown)).toContain('action "act-missing" not found');
    expect(JSON.stringify(await read())).toBe(before);
    await server.close();

    const base = validationFeature();
    const twice: Feature = { ...base, surfaces: [...base.surfaces, { ...base.surfaces[0]!, id: asSurfaceId('srf-copy') }] };
    const dup = await setup(twice);
    const dupBefore = JSON.stringify(await dup.read());
    const ambiguous = await dup.batch([{ kind: 'add_effect', actionId: VALIDATION.validate, effect }]);
    expect(errored(ambiguous)).toBe(true);
    expect(rawText(ambiguous)).toMatch(/ambiguous; name its surfaceId explicitly/);
    expect(JSON.stringify(await dup.read())).toBe(dupBefore);
    await dup.server.close();
  });
});
