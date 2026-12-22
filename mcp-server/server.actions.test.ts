import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryFeatureRepository } from '../src/features/behavior-model/testing';
import { parseTextContent, setup } from './__tests__/serverTestKit';

describe('MCP server', () => {
  describe('action actor and no_feedback', () => {
    type Ack = { ok: boolean; id?: string; refs?: Record<string, string> };

    const sensorFeature = async (client: Client) => {
      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: { name: 'Sensors', description: 'Readings nobody taps.' }
        })
      ) as { id: string };
      const built = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId: created.id,
            operations: [
              {
                kind: 'add_surface',
                ref: 'hub',
                name: 'Hub',
                type: 'custom',
                description: 'Where readings arrive.'
              },
              {
                kind: 'add_state_definition',
                surfaceRef: 'hub',
                path: 'hub.armed',
                type: 'boolean',
                defaultValue: false,
                description: 'Whether the hub listens.'
              },
              {
                kind: 'add_action',
                ref: 'reading',
                surfaceRef: 'hub',
                name: 'Record reading',
                intent: 'Store a reading pushed by a sensor.',
                actor: 'system'
              },
              {
                kind: 'add_action',
                ref: 'arm',
                surfaceRef: 'hub',
                name: 'Arm the hub',
                intent: 'A person arms the hub.'
              }
            ]
          }
        })
      ) as Ack;
      return { featureId: created.id, refs: built.refs! };
    };

    const actorOf = async (
      repo: InMemoryFeatureRepository,
      featureId: string,
      actionId: string
    ): Promise<unknown> => {
      const feature = await repo.get(featureId as never);
      const action = feature?.surfaces.flatMap((s) => s.actions).find((a) => a.id === actionId);
      return (action as { actor?: unknown } | undefined)?.actor;
    };

    it('round-trips actor through the batch and the granular tools, and null clears it', async () => {
      const { client, server, repo } = await setup();
      const { featureId, refs } = await sensorFeature(client);
      expect(await actorOf(repo, featureId, refs.reading!)).toBe('system');
      // Absent stays absent in storage: the default is derived, never written.
      expect(await actorOf(repo, featureId, refs.arm!)).toBeUndefined();

      const added = parseTextContent(
        await client.callTool({
          name: 'add_action',
          arguments: {
            featureId,
            surfaceId: refs.hub,
            name: 'Nightly purge',
            intent: 'Drop readings older than a month.',
            actor: 'schedule'
          }
        })
      ) as Ack;
      expect(await actorOf(repo, featureId, added.id!)).toBe('schedule');

      await client.callTool({
        name: 'update_action',
        arguments: { featureId, surfaceId: refs.hub, actionId: refs.arm, actor: 'event' }
      });
      expect(await actorOf(repo, featureId, refs.arm!)).toBe('event');

      const cleared = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            operations: [
              { kind: 'update_action', surfaceId: refs.hub, actionId: refs.arm, actor: null }
            ]
          }
        })
      ) as Ack;
      expect(cleared.ok).toBe(true);
      expect(await actorOf(repo, featureId, refs.arm!)).toBeUndefined();
      await server.close();
    });

    it('refuses an actor outside the vocabulary, in a batch as in a granular call', async () => {
      const { client, server } = await setup();
      const { featureId, refs } = await sensorFeature(client);
      const batch = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            operations: [
              { kind: 'update_action', surfaceId: refs.hub, actionId: refs.arm, actor: 'robot' }
            ]
          }
        })
      ) as { ok: boolean; validation: { errors: readonly string[] } };
      expect(batch.ok).toBe(false);
      expect(batch.validation.errors.join()).toContain('unknown actor "robot"');

      const granular = (await client.callTool({
        name: 'update_action',
        arguments: { featureId, surfaceId: refs.hub, actionId: refs.arm, actor: 'robot' }
      })) as { isError?: boolean };
      expect(granular.isError).toBe(true);
      await server.close();
    });

    it('shows the effective actor on every read of an action', async () => {
      const { client, server } = await setup();
      const { featureId, refs } = await sensorFeature(client);

      const index = parseTextContent(
        await client.callTool({ name: 'get_feature', arguments: { featureId } })
      ) as { surfaces: readonly { actions: readonly { id: string; actor: string }[] }[] };
      const indexed = Object.fromEntries(
        index.surfaces.flatMap((s) => s.actions).map((a) => [a.id, a.actor])
      );
      expect(indexed[refs.reading!]).toBe('system');
      expect(indexed[refs.arm!]).toBe('user');

      const listed = parseTextContent(
        await client.callTool({ name: 'list_actions', arguments: { featureId } })
      ) as readonly { actionId: string; actor: string }[];
      expect(listed.find((a) => a.actionId === refs.reading)?.actor).toBe('system');
      expect(listed.find((a) => a.actionId === refs.arm)?.actor).toBe('user');

      const focused = parseTextContent(
        await client.callTool({
          name: 'get_action',
          arguments: { featureId, actionId: refs.arm }
        })
      ) as { actor: string; action: { actor?: string } };
      // The derived value sits beside the stored action, which says nothing.
      expect(focused.actor).toBe('user');
      expect(focused.action.actor).toBeUndefined();
      await server.close();
    });

    it('accepts no_feedback with onBlocked:true and refuses it as a success effect', async () => {
      const { client, server, repo } = await setup();
      const { featureId, refs } = await sensorFeature(client);
      const effect = {
        type: 'no_feedback',
        reason: 'The arm button is inert until pairing completes.',
        description: 'A blocked attempt to arm shows nothing, on purpose.'
      };

      const refused = (await client.callTool({
        name: 'add_effect',
        arguments: { featureId, surfaceId: refs.hub, actionId: refs.arm, effect }
      })) as { isError?: boolean; content: readonly { text: string }[] };
      expect(refused.isError).toBe(true);
      expect(refused.content[0]?.text).toContain("only valid among an action's onBlocked effects");

      const accepted = parseTextContent(
        await client.callTool({
          name: 'add_effect',
          arguments: { featureId, surfaceId: refs.hub, actionId: refs.arm, effect, onBlocked: true }
        })
      ) as Ack;
      expect(accepted.ok).toBe(true);

      const viaBatch = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            operations: [
              {
                kind: 'add_effect',
                surfaceId: refs.hub,
                actionId: refs.reading,
                onBlocked: true,
                effect
              }
            ]
          }
        })
      ) as Ack;
      expect(viaBatch.ok).toBe(true);

      const feature = await repo.get(featureId as never);
      const actions = feature!.surfaces.flatMap((s) => s.actions);
      for (const id of [refs.arm, refs.reading]) {
        const action = actions.find((a) => a.id === id)!;
        expect(action.effects).toHaveLength(0);
        expect(action.onBlockedEffects?.map((e) => e.type)).toEqual(['no_feedback']);
      }
      await server.close();
    });
  });

  describe('action exposures', () => {
    type Batch = {
      ok: boolean;
      refs?: Record<string, string>;
      created?: readonly { kind: string; id: string; key?: string }[];
      validation?: { errors: readonly string[] };
    };
    type StoredExposure = {
      id: string;
      channel: string;
      operation?: string;
      withheld?: { reason: string };
    };

    const batch = async (client: Client, featureId: string, operations: unknown[]) =>
      parseTextContent(
        await client.callTool({ name: 'apply_batch', arguments: { featureId, operations } })
      ) as Batch;

    // Update issue is offered on every channel; Delete issue is kept off MCP on
    // purpose. The example the change was asked with.
    const issueFeature = async (client: Client) => {
      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: { name: 'Issues', description: 'Track issues.' }
        })
      ) as { id: string };
      const built = await batch(client, created.id, [
        {
          kind: 'add_surface',
          ref: 'board',
          name: 'Board',
          type: 'screen',
          description: 'Issues.'
        },
        {
          kind: 'add_action',
          ref: 'update',
          surfaceRef: 'board',
          name: 'Update issue',
          intent: 'Edit an issue.'
        },
        {
          kind: 'add_action',
          ref: 'delete',
          surfaceRef: 'board',
          name: 'Delete issue',
          intent: 'Drop an issue.'
        },
        {
          kind: 'add_action_exposure',
          ref: 'upUi',
          surfaceRef: 'board',
          actionRef: 'update',
          channel: 'ui'
        },
        {
          kind: 'add_action_exposure',
          ref: 'upApi',
          surfaceRef: 'board',
          actionRef: 'update',
          channel: 'api',
          operation: 'PUT /issues/:id'
        },
        {
          kind: 'add_action_exposure',
          ref: 'upMcp',
          surfaceRef: 'board',
          actionRef: 'update',
          channel: 'mcp',
          operation: 'update_issue'
        },
        {
          kind: 'add_action_exposure',
          ref: 'delApi',
          surfaceRef: 'board',
          actionRef: 'delete',
          channel: 'api',
          operation: 'DELETE /issues/:id'
        },
        {
          kind: 'add_action_exposure',
          ref: 'delMcp',
          surfaceRef: 'board',
          actionRef: 'delete',
          channel: 'mcp',
          withheld: { reason: 'Deleting is never left to an agent.' }
        }
      ]);
      expect(built.validation?.errors ?? []).toEqual([]);
      expect(built.ok).toBe(true);
      return { featureId: created.id, refs: built.refs!, created: built.created ?? [] };
    };

    const exposuresOf = async (
      repo: InMemoryFeatureRepository,
      featureId: string,
      actionId: string
    ): Promise<readonly StoredExposure[] | undefined> => {
      const feature = await repo.get(featureId as never);
      const action = feature?.surfaces.flatMap((s) => s.actions).find((a) => a.id === actionId);
      return (action as { exposures?: readonly StoredExposure[] } | undefined)?.exposures;
    };

    it('authors exposures in the same batch as their action and names their index keys', async () => {
      const { client, server, repo } = await setup();
      const { featureId, refs, created } = await issueFeature(client);

      const update = await exposuresOf(repo, featureId, refs.update!);
      expect(update?.map((e) => [e.channel, e.operation])).toEqual([
        ['ui', undefined],
        ['api', 'PUT /issues/:id'],
        ['mcp', 'update_issue']
      ]);
      const del = await exposuresOf(repo, featureId, refs.delete!);
      expect(del?.find((e) => e.channel === 'mcp')).toEqual({
        id: refs.delMcp,
        channel: 'mcp',
        withheld: { reason: 'Deleting is never left to an agent.' }
      });

      const minted = created.filter((c) => c.kind === 'action_exposure');
      expect(minted).toHaveLength(5);
      expect(minted.find((c) => c.id === refs.upApi)?.key).toBe(`exposure:${refs.upApi}`);
      await server.close();
    });

    it('shows the declared channels on the cheap reads and says nothing for an action without any', async () => {
      const { client, server } = await setup();
      const { featureId, refs } = await issueFeature(client);
      await batch(client, featureId, [
        {
          kind: 'add_action',
          ref: 'bare',
          surfaceId: refs.board,
          name: 'Archive issue',
          intent: 'Hide it.'
        }
      ]);

      const listed = parseTextContent(
        await client.callTool({ name: 'list_actions', arguments: { featureId } })
      ) as readonly { actionName: string; exposures?: { offered: string[]; withheld: string[] } }[];
      const by = Object.fromEntries(listed.map((a) => [a.actionName, a.exposures]));
      expect(by['Update issue']).toEqual({ offered: ['ui', 'api', 'mcp'], withheld: [] });
      expect(by['Delete issue']).toEqual({ offered: ['api'], withheld: ['mcp'] });
      // Undeclared is not a statement: no empty block, no "missing" marker.
      expect(by['Archive issue']).toBeUndefined();

      const index = parseTextContent(
        await client.callTool({ name: 'get_feature', arguments: { featureId } })
      ) as { surfaces: readonly { actions: readonly { name: string; exposures?: unknown }[] }[] };
      const indexed = index.surfaces.flatMap((s) => s.actions);
      expect(indexed.find((a) => a.name === 'Delete issue')?.exposures).toEqual({
        offered: ['api'],
        withheld: ['mcp']
      });
      await server.close();
    });

    it('refuses what an exposure cannot say, with the sentence that explains it', async () => {
      const { client, server } = await setup();
      const { featureId, refs } = await issueFeature(client);
      const refused = async (op: Record<string, unknown>, needle: string) => {
        const r = await batch(client, featureId, [
          { surfaceId: refs.board, actionId: refs.delete, ...op }
        ]);
        expect(r.ok).toBe(false);
        expect(r.validation?.errors.join('\n')).toContain(needle);
      };
      await refused(
        { kind: 'add_action_exposure', channel: 'webhook' },
        'unknown channel "webhook"'
      );
      await refused(
        { kind: 'add_action_exposure', channel: 'cli', withheld: {} },
        'a withheld exposure needs withheld.reason'
      );
      await refused(
        {
          kind: 'add_action_exposure',
          channel: 'cli',
          operation: 'issue rm',
          withheld: { reason: 'No.' }
        },
        'a withheld exposure takes no operation'
      );
      await refused(
        { kind: 'add_action_exposure', channel: 'mcp', operation: 'delete_issue' },
        'exposed on mcp and withheld from mcp at once'
      );
      // One address runs one behavior, spacing aside.
      await refused(
        { kind: 'add_action_exposure', channel: 'api', operation: 'PUT  /issues/:id' },
        `is already exposed by action ${refs.update}`
      );
      await server.close();
    });

    it('updates, clears and removes an exposure, and drops them with their action', async () => {
      const { client, server, repo } = await setup();
      const { featureId, refs } = await issueFeature(client);

      const offered = await batch(client, featureId, [
        {
          kind: 'update_action_exposure',
          surfaceId: refs.board,
          actionId: refs.delete,
          exposureId: refs.delMcp,
          withheld: null,
          operation: 'delete_issue'
        }
      ]);
      expect(offered.ok).toBe(true);
      expect(
        (await exposuresOf(repo, featureId, refs.delete!))?.find((e) => e.id === refs.delMcp)
      ).toEqual({
        id: refs.delMcp,
        channel: 'mcp',
        operation: 'delete_issue'
      });

      // An update that names nothing is refused, never acked as a silent no-op.
      const empty = (await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId,
          operations: [
            {
              kind: 'update_action_exposure',
              surfaceId: refs.board,
              actionId: refs.delete,
              exposureId: refs.delMcp
            }
          ]
        }
      })) as { isError?: boolean; content: { text: string }[] };
      expect(empty.isError).toBe(true);
      expect(empty.content[0]!.text).toContain('nothing to update');

      await batch(client, featureId, [
        {
          kind: 'remove_action_exposure',
          surfaceId: refs.board,
          actionId: refs.delete,
          exposureId: refs.delMcp
        },
        {
          kind: 'remove_action_exposure',
          surfaceId: refs.board,
          actionId: refs.delete,
          exposureId: refs.delApi
        }
      ]);
      // The last one removed drops the field: the action reads as before any.
      expect(await exposuresOf(repo, featureId, refs.delete!)).toBeUndefined();

      await batch(client, featureId, [
        { kind: 'remove_action', surfaceId: refs.board, actionId: refs.update }
      ]);
      const feature = await repo.get(featureId as never);
      expect(JSON.stringify(feature)).not.toContain('update_issue');
      await server.close();
    });

    it('lets a rule read the channel a call arrives through, and refuses a call on a withheld channel', async () => {
      const { client, server } = await setup();
      const { featureId, refs } = await issueFeature(client);
      const guarded = await batch(client, featureId, [
        { kind: 'add_action_exposure', surfaceId: refs.board, actionId: refs.delete, channel: 'webmcp', operation: 'delete_issue' },
        {
          kind: 'add_parameter',
          surfaceId: refs.board,
          actionId: refs.delete,
          name: 'confirmed',
          type: 'boolean',
          required: false,
          defaultValue: false,
          description: 'The person confirmed the deletion.'
        },
        {
          kind: 'add_action_rule',
          surfaceId: refs.board,
          actionId: refs.delete,
          rule: {
            category: 'permissions',
            description: 'An agent in the page asks the person first.',
            condition: {
              kind: 'all',
              conditions: [
                { left: { kind: 'param', name: '$channel' }, operator: 'equals', right: 'webmcp' },
                { left: { kind: 'param', name: 'confirmed' }, operator: 'is_false' }
              ]
            },
            effect: { type: 'block_action', reason: 'Ask the person to confirm.', description: 'Refused.' }
          }
        },
        ...[
          ['webmcp, unconfirmed', 'webmcp', false, 'blocked'],
          ['webmcp, confirmed', 'webmcp', true, 'success'],
          ['api', 'api', false, 'success'],
          ['mcp is withheld', 'mcp', true, 'blocked']
        ].map(([name, channel, confirmed, expectedStatus]) => ({
          kind: 'add_scenario',
          surfaceId: refs.board,
          actionId: refs.delete,
          name,
          description: `Delete through ${channel}.`,
          parameterOverrides: [
            { parameterName: '$channel', value: channel },
            { parameterName: 'confirmed', value: confirmed }
          ],
          expectedStatus
        }))
      ]);
      expect(guarded.validation?.errors ?? []).toEqual([]);
      expect(guarded.ok).toBe(true);
      const run = guarded as unknown as { scenarios?: { run: number; failed: readonly unknown[] } };
      expect(run.scenarios?.run).toBe(4);
      expect(run.scenarios?.failed).toEqual([]);
      await server.close();
    });

    it('refuses a channel read that can never hold', async () => {
      const { client, server } = await setup();
      const { featureId, refs } = await issueFeature(client);
      const rule = (right: string) => ({
        category: 'permissions',
        description: 'Channel guard.',
        condition: { left: { kind: 'param', name: '$channel' }, operator: 'equals', right },
        effect: { type: 'block_action', reason: 'No.', description: 'Refused.' }
      });
      // cli is not offered: a call can never arrive through it.
      const unoffered = await batch(client, featureId, [
        { kind: 'add_action_rule', surfaceId: refs.board, actionId: refs.update, rule: rule('cli') }
      ]);
      expect(unoffered.ok).toBe(false);
      expect(unoffered.validation?.errors.join('\n')).toContain('a channel the action is not offered on');

      // An action with no exposure has no caller channel at all.
      const bare = await batch(client, featureId, [
        { kind: 'add_action', ref: 'bare', surfaceId: refs.board, name: 'Archive issue', intent: 'Hide it.' },
        { kind: 'add_action_rule', surfaceId: refs.board, actionRef: 'bare', rule: rule('ui') }
      ]);
      expect(bare.ok).toBe(false);
      expect(bare.validation?.errors.join('\n')).toContain('add_action_exposure');

      // The name is reserved.
      const reserved = await batch(client, featureId, [
        {
          kind: 'add_parameter',
          surfaceId: refs.board,
          actionId: refs.update,
          name: '$channel',
          type: 'string',
          required: false,
          description: 'Clash.'
        }
      ]);
      expect(reserved.ok).toBe(false);
      expect(reserved.validation?.errors.join('\n')).toContain('is reserved');
      await server.close();
    });
  });

  describe('simulate_steps', () => {
    type Walk = {
      ok: boolean;
      persisted?: boolean;
      errors?: readonly string[];
      batch?: { refs: Record<string, string> };
      notRun?: number;
      steps?: readonly {
        actionName: string;
        status: string;
        refusedBecause: readonly string[];
        changes: readonly { path: string; before: unknown; after: unknown }[];
        movedTo: { surfaceName: string } | null;
      }[];
      finalState?: Record<string, unknown>;
    };
    const walk = async (client: Client, args: Record<string, unknown>) =>
      parseTextContent(await client.callTool({ name: 'simulate_steps', arguments: args })) as Walk;

    // A cart built entirely by the call: it exists nowhere, and stays nowhere.
    const cartOps = [
      { kind: 'add_surface', ref: 'cart', name: 'Cart', type: 'screen', description: 'The cart.' },
      { kind: 'add_surface', ref: 'done', name: 'Thanks', type: 'screen', description: 'Order placed.' },
      {
        kind: 'add_state_definition',
        surfaceRef: 'cart',
        path: 'cart.items',
        type: 'number',
        defaultValue: 0,
        description: 'Items in the cart.',
        sharedWith: ['done']
      },
      { kind: 'add_action', ref: 'add', surfaceRef: 'cart', name: 'Add item', intent: 'Put one item in.' },
      {
        kind: 'add_effect',
        surfaceRef: 'cart',
        actionRef: 'add',
        effect: {
          type: 'set_state',
          path: 'cart.items',
          value: { kind: 'add', left: { kind: 'state', path: 'cart.items' }, right: { kind: 'literal', value: 1 } },
          description: 'One more item.'
        }
      },
      { kind: 'add_action', ref: 'checkout', surfaceRef: 'cart', name: 'Check out', intent: 'Place the order.' },
      {
        kind: 'add_action_rule',
        surfaceRef: 'cart',
        actionRef: 'checkout',
        rule: {
          category: 'validation',
          description: 'Nothing to order.',
          condition: { left: 'cart.items', operator: 'equals', right: 0 },
          effect: { type: 'block_action', reason: 'Your cart is empty.', description: 'Refused.' }
        }
      },
      {
        kind: 'add_effect',
        surfaceRef: 'cart',
        actionRef: 'checkout',
        effect: { type: 'transition_surface', targetRef: 'done', description: 'Show the thanks page.' }
      }
    ];

    it('walks a feature that exists only in the call, and saves nothing', async () => {
      const { client, server, repo } = await setup();
      const before = (await repo.list()).length;
      const result = await walk(client, {
        featureId: 'draft-cart',
        blank: true,
        operations: cartOps,
        steps: [{ actionRef: 'checkout' }, { actionRef: 'add' }, { actionRef: 'checkout' }]
      });
      expect(result.errors ?? []).toEqual([]);
      expect(result.ok).toBe(true);
      expect(result.persisted).toBe(false);
      const [refused, added, placed] = result.steps!;
      expect(refused).toMatchObject({ actionName: 'Check out', status: 'blocked', refusedBecause: ['Your cart is empty.'] });
      expect(refused!.changes).toEqual([]);
      expect(added!.changes).toEqual([{ path: 'cart.items', before: 0, after: 1 }]);
      expect(placed).toMatchObject({ status: 'success', movedTo: { surfaceName: 'Thanks' } });
      expect((result.finalState as { cart: { items: number } }).cart.items).toBe(1);
      expect((await repo.list()).length).toBe(before);
      await server.close();
    });

    it('stops at the first refusal when asked, and refuses a batch that does not validate', async () => {
      const { client, server } = await setup();
      const stopped = await walk(client, {
        blank: true,
        operations: cartOps,
        steps: [{ actionRef: 'checkout' }, { actionRef: 'add' }],
        stopOnBlocked: true
      });
      expect(stopped.steps).toHaveLength(1);
      expect(stopped.notRun).toBe(1);

      const invalid = await walk(client, {
        blank: true,
        operations: [
          ...cartOps,
          {
            kind: 'add_action_rule',
            surfaceRef: 'cart',
            actionRef: 'add',
            rule: {
              category: 'validation',
              description: 'Bad path.',
              condition: { left: 'cart.nothing', operator: 'equals', right: 0 },
              effect: { type: 'block_action', reason: 'x', description: 'x' }
            }
          }
        ],
        steps: [{ actionRef: 'add' }]
      });
      expect(invalid.ok).toBe(false);
      expect(invalid.errors?.join('\n')).toContain('cart.nothing');
      expect(invalid.steps).toBeUndefined();
      await server.close();
    });

    it('keeps a model across calls: ids replay, a later batch addresses an earlier one, scenarios and model check run in memory', async () => {
      const { client, server, repo } = await setup();
      const before = (await repo.list()).length;
      type Batch = { ok: boolean; batch: { refs: Record<string, string>; mintedIds: string[]; created: { op: number; kind: string; id: string }[]; scenarios?: { run: number; failed: unknown[] } } };
      const first = (await walk(client, { blank: true, operations: cartOps })) as unknown as Batch;
      expect(first.ok).toBe(true);
      const checkoutId = first.batch.refs.checkout!;

      // A second batch, stored model first, then the new operation that names an
      // action of the first batch by its id: the ids replay, so it resolves.
      const scenarioOp = {
        kind: 'add_scenario',
        surfaceId: first.batch.refs.cart,
        actionId: checkoutId,
        name: 'Empty cart is refused',
        description: 'Nothing to order.',
        expectedStatus: 'blocked'
      };
      const second = (await walk(client, {
        blank: true,
        operations: [...cartOps, scenarioOp],
        mintedIds: first.batch.mintedIds,
        newOperationsFrom: cartOps.length
      })) as unknown as Batch;
      expect(second.ok).toBe(true);
      expect(second.batch.refs.checkout).toBe(checkoutId);
      expect(second.batch.created.map((c) => [c.op, c.kind])).toEqual([[0, 'scenario']]);
      expect(second.batch.scenarios).toMatchObject({ run: 1, failed: [] });
      expect(second.batch.mintedIds.slice(0, first.batch.mintedIds.length)).toEqual(first.batch.mintedIds);

      const full = (await walk(client, {
        blank: true,
        operations: [...cartOps, scenarioOp],
        mintedIds: second.batch.mintedIds,
        runScenarios: true,
        modelCheck: { maxDepth: 3 },
        includeFeature: true
      })) as unknown as {
        scenarios: { run: number; passed: number };
        modelCheck: { statesExplored: number; deadActions: unknown[] };
        feature: { surfaces: { actions: { id: string }[] }[] };
      };
      expect(full.scenarios).toMatchObject({ run: 1, passed: 1 });
      expect(full.modelCheck.statesExplored).toBeGreaterThan(0);
      expect(full.modelCheck.deadActions).toEqual([]);
      expect(full.feature.surfaces.flatMap((s) => s.actions).map((a) => a.id)).toContain(checkoutId);
      expect((await repo.list()).length).toBe(before);

      // Landing the model for real keeps every id it was tried with.
      const created = parseTextContent(
        await client.callTool({ name: 'create_feature', arguments: { name: 'Cart', description: 'A cart.' } })
      ) as { id: string };
      const landed = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId: created.id,
            operations: [...cartOps, scenarioOp],
            mintedIds: second.batch.mintedIds
          }
        })
      ) as { ok: boolean; refs: Record<string, string>; scenarios: { run: number; failed: unknown[] } };
      expect(landed.ok).toBe(true);
      expect(landed.refs).toEqual(second.batch.refs);
      expect(landed.scenarios).toMatchObject({ failed: [] });
      await server.close();
    });

    it('walks a stored feature with a pending change, and the stored feature stays as it was', async () => {
      const { client, server, repo } = await setup();
      const created = parseTextContent(
        await client.callTool({ name: 'create_feature', arguments: { name: 'Cart', description: 'A cart.' } })
      ) as { id: string };
      const built = parseTextContent(
        await client.callTool({ name: 'apply_batch', arguments: { featureId: created.id, operations: cartOps } })
      ) as { refs: Record<string, string> };
      const stored = JSON.stringify(await repo.get(created.id as never));

      // The pending change lifts the rule: the walk shows the feature as it would be.
      const feature = await repo.get(created.id as never);
      const rule = feature!.surfaces.flatMap((s) => s.actions).find((a) => a.name === 'Check out')!.rules[0]!;
      const result = await walk(client, {
        featureId: created.id,
        operations: [
          { kind: 'remove_action_rule', surfaceId: built.refs.cart, actionId: built.refs.checkout, ruleId: rule.id }
        ],
        steps: [{ actionId: built.refs.checkout }]
      });
      expect(result.steps![0]!.status).toBe('success');
      expect(JSON.stringify(await repo.get(created.id as never))).toBe(stored);

      const unknown = (await client.callTool({
        name: 'simulate_steps',
        arguments: { featureId: created.id, steps: [{ actionId: 'nope' }] }
      })) as { isError?: boolean; content: { text: string }[] };
      expect(unknown.isError).toBe(true);
      expect(unknown.content[0]!.text).toContain('Check out');
      await server.close();
    });

    it('reads the rest of the project only when something runs', async () => {
      const { client, server, repo } = await setup();
      const created = parseTextContent(
        await client.callTool({
          name: 'create_project',
          arguments: {
            name: 'Shop',
            description: 'Two features',
            features: [
              { name: 'Cart', description: 'The cart' },
              { name: 'Stock', description: 'The stock' }
            ]
          }
        })
      ) as { features: readonly { id: string }[] };
      const [cart, stock] = created.features.map((f) => f.id);
      const built = await walk(client, { featureId: cart, operations: cartOps, includeFeature: true });
      expect(built.ok).toBe(true);
      const read: string[] = [];
      const get = repo.get.bind(repo);
      repo.get = async (id) => {
        read.push(String(id));
        return get(id);
      };

      const computed = await walk(client, { featureId: cart, operations: cartOps, includeFeature: true });
      expect(computed.ok).toBe(true);
      expect(read).not.toContain(stock);

      await walk(client, { featureId: cart, operations: cartOps, steps: [{ actionRef: 'add' }] });
      expect(read).toContain(stock);
      await server.close();
    });
  });
});
