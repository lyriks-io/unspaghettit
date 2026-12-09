import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { fixedClock } from '../../src/shared/domain/Clock';
import { InMemoryFeatureRepository } from '../../src/features/behavior-model/infrastructure/persistence/InMemoryFeatureRepository';
import { buildServer } from '../server';

/**
 * EVO-131: apply_batch refuses an add_action that carries its parameters,
 * effects or onBlockedEffects inline, before anything is written, and names
 * the operations that do carry them; the multi-operation form keeps them.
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
  return { server, repo, call };
};

const rawText = (r: unknown): string => {
  const content = (r as { content?: readonly { type: string; text: string }[] }).content;
  return content?.[0]?.text ?? '';
};
const parse = <T = Record<string, unknown>>(r: unknown): T => JSON.parse(rawText(r)) as T;

const message = { type: 'show_message', message: 'Saved', description: 'Saved.' };

const board = async (call: Awaited<ReturnType<typeof setup>>['call']) => {
  const created = parse<{ id: string }>(await call('create_feature', { name: 'Board', description: 'A board.' }));
  const first = parse<{ ok: boolean; refs: Record<string, string> }>(
    await call('apply_batch', {
      featureId: created.id,
      operations: [{ kind: 'add_surface', ref: 's', name: 'Board', type: 'screen', description: 'The board.' }]
    })
  );
  expect(first.ok).toBe(true);
  return { featureId: created.id, surfaceId: first.refs.s! };
};

describe('add_action with inline children through apply_batch (EVO-131)', () => {
  it.each([
    ['parameters', [{ name: 'note', type: 'string', required: false, description: 'Note.' }]],
    ['effects', [message]],
    ['onBlockedEffects', [message]]
  ])('refuses inline %s before the batch writes anything [criterion:ac-leaf-a9395c56-95bf-4a80-bf88-518b45ddffbd]', async (field, value) => {
    const { server, repo, call } = await setup();
    const { featureId, surfaceId } = await board(call);
    const before = JSON.stringify(await repo.get(featureId as never));
    const result = await call('apply_batch', {
      featureId,
      operations: [
        { kind: 'add_action', ref: 'ok', surfaceId, name: 'Earlier', intent: 'An earlier, valid operation.' },
        { kind: 'add_action', ref: 'a', surfaceId, name: 'Inline', intent: 'Carries children inline.', [field]: value }
      ]
    });
    expect((result as { isError?: boolean }).isError).toBe(true);
    expect(rawText(result)).toContain(`unsupported inline fields: ${field}`);
    expect(JSON.stringify(await repo.get(featureId as never))).toBe(before);
    await server.close();
  });

  it('lists every unsupported field and points to add_parameter and add_effect with onBlocked:true [criterion:ac-leaf-38c6058c-5aca-4134-a250-a930a1bb67ee]', async () => {
    const { server, call } = await setup();
    const { featureId, surfaceId } = await board(call);
    const result = await call('apply_batch', {
      featureId,
      operations: [
        {
          kind: 'add_action',
          surfaceId,
          name: 'Inline',
          intent: 'Carries children inline.',
          parameters: [{ name: 'note', type: 'string' }],
          effects: [message],
          onBlockedEffects: [message]
        }
      ]
    });
    const text = rawText(result);
    expect(text).toContain('unsupported inline fields: parameters, effects, onBlockedEffects');
    expect(text).toContain('add_parameter');
    expect(text).toContain('add_effect');
    expect(text).toContain('onBlocked:true');
    await server.close();
  });

  it('keeps every parameter and effect of the multi-operation form, with the minted ids returned [criterion:ac-leaf-e9f37820-290c-4580-a2b9-48fd2b3c4653]', async () => {
    const { server, repo, call } = await setup();
    const { featureId, surfaceId } = await board(call);
    const ack = parse<{ ok: boolean; refs: Record<string, string> }>(
      await call('apply_batch', {
        featureId,
        operations: [
          { kind: 'add_action', ref: 'a', surfaceId, name: 'Save', intent: 'Save the board.' },
          { kind: 'add_parameter', ref: 'p', surfaceId, actionRef: 'a', name: 'note', type: 'string', required: false, description: 'Note.' },
          { kind: 'add_effect', ref: 'e', surfaceId, actionRef: 'a', effect: message },
          { kind: 'add_effect', ref: 'b', surfaceId, actionRef: 'a', onBlocked: true, effect: { type: 'show_message', message: 'Refused', description: 'Refused.' } }
        ]
      })
    );
    expect(ack.ok).toBe(true);
    const stored = await repo.get(featureId as never);
    const action = stored!.surfaces[0]!.actions.find((a) => String(a.id) === ack.refs.a)!;
    expect(action.parameters.map((p) => String(p.id))).toEqual([ack.refs.p]);
    expect(action.effects.map((e) => String(e.id))).toEqual([ack.refs.e]);
    expect(action.onBlockedEffects?.map((e) => String(e.id))).toEqual([ack.refs.b]);
    for (const ref of ['a', 'p', 'e', 'b']) expect(ack.refs[ref]).toMatch(/^guid-\d+$/);
    await server.close();
  });
});
