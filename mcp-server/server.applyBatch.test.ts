import { describe, expect, it } from 'vitest';
import { parseTextContent, setup } from './__tests__/serverTestKit';

describe('MCP server', () => {
  it('apply_batch creates surface + action + rule in one call using named refs', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Batch demo', description: 'Batch operation integration test.' }
      })
    ) as { id: string };

    const result = await client.callTool({
      name: 'apply_batch',
      arguments: {
        featureId: created.id,
        operations: [
          {
            kind: 'add_surface',
            ref: 'shop',
            name: 'Shop',
            type: 'screen',
            description: 'Shop screen for batch operation testing.'
          },
          // apply_batch now runs reference-integrity validation (paths must be
          // declared on the surface they're referenced from). Declare the
          // path the rule reads from before the rule itself.
          {
            kind: 'add_state_definition',
            surfaceRef: 'shop',
            path: 'user.signedIn',
            type: 'boolean',
            defaultValue: false,
            description: 'Whether the current user is signed in.'
          },
          {
            kind: 'add_action',
            ref: 'addToCart',
            surfaceRef: 'shop',
            name: 'Add to cart',
            intent: 'Append focused product to cart.'
          },
          {
            kind: 'add_action_rule',
            surfaceRef: 'shop',
            actionRef: 'addToCart',
            rule: {
              category: 'permissions',
              condition: { left: 'user.signedIn', operator: 'is_false' },
              description: 'Blocks cart additions from signed-out users.',
              effect: {
                type: 'block_action',
                reason: 'Sign in to add to cart.',
                description: 'Rejects the add-to-cart action until sign-in.'
              }
            }
          }
        ]
      }
    });

    const ack = parseTextContent(result) as {
      ok: true;
      featureId: string;
      appliedCount: number;
      refs: Record<string, string>;
    };
    expect(ack.ok).toBe(true);
    expect(ack.appliedCount).toBe(4);
    expect(Object.keys(ack.refs).sort()).toEqual(['addToCart', 'shop']);

    const persisted = await repo.get(created.id as never);
    expect(persisted?.surfaces).toHaveLength(1);
    const surface = persisted!.surfaces[0]!;
    expect(surface.name).toBe('Shop');
    expect(surface.id).toBe(ack.refs.shop);
    expect(surface.actions).toHaveLength(1);
    expect(surface.actions[0]?.id).toBe(ack.refs.addToCart);
    expect(surface.actions[0]?.rules).toHaveLength(1);
    expect(surface.actions[0]?.rules[0]?.category).toBe('permissions');
    await server.close();
  });

  it('apply_batch is atomic. Bad op rolls back the whole batch', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Atomic test', description: 'Verifies failed batches roll back.' }
      })
    ) as { id: string };
    const before = await repo.get(created.id as never);

    const result = await client.callTool({
      name: 'apply_batch',
      arguments: {
        featureId: created.id,
        operations: [
          {
            kind: 'add_surface',
            ref: 's1',
            name: 'S1',
            type: 'screen',
            description: 'Surface created before the failing operation.'
          },
          { kind: 'add_action', surfaceRef: 'unknownRef', name: 'oops', intent: 'fail' }
        ]
      }
    });
    const r = result as { isError: boolean; content: { text: string }[] };
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toMatch(/unknownRef/);

    const after = await repo.get(created.id as never);
    expect(after?.updatedAt).toBe(before?.updatedAt);
    expect(after?.surfaces).toHaveLength(0);
    await server.close();
  });

  it('apply_batch rejects a condition-less surface invariant instead of persisting it (the vanish bug)', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: {
          name: 'Vanish repro',
          description: 'A condition-less invariant must never reach disk.'
        }
      })
    ) as { id: string };

    const surfaceAck = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            {
              kind: 'add_surface',
              ref: 'tasks',
              name: 'Tasks',
              type: 'screen',
              description: 'Where tasks are managed.'
            }
          ]
        }
      })
    ) as { refs: Record<string, string> };
    const surfaceId = surfaceAck.refs.tasks!;

    // The exact malformed op from the bug report: a description but no
    // condition (nor name / message). It used to persist as { id, description }
    // and crash the loader on the next cold read, silently evicting the whole
    // feature. It must now be rejected at write time.
    const result = await client.callTool({
      name: 'apply_batch',
      arguments: {
        featureId: created.id,
        operations: [
          {
            kind: 'add_surface_invariant',
            surfaceId,
            description: 'A task always has a non-empty title.'
          }
        ]
      }
    });
    const r = parseTextContent(result) as {
      ok: boolean;
      validation?: { valid: boolean; errors?: string[] };
    };
    expect(r.ok).toBe(false);
    expect(r.validation?.errors?.some((e) => e.includes('missing a condition'))).toBe(true);

    // The poison never reached disk: the surface has no invariants and the
    // feature still resolves on a fresh read.
    const persisted = await repo.get(created.id as never);
    expect(persisted?.surfaces[0]?.invariants ?? []).toHaveLength(0);
    await server.close();
  });

  it('apply_batch dryRun deep-validates rule shapes instead of reporting valid:true', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: {
          name: 'Shape gate',
          description: 'Malformed rules must fail the dry run, not just later.'
        }
      })
    ) as { id: string };

    const scaffold = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            {
              kind: 'add_surface',
              ref: 'cart',
              name: 'Cart',
              type: 'screen',
              description: 'Where the cart is shown.'
            },
            {
              kind: 'add_state_definition',
              surfaceRef: 'cart',
              path: 'cart.itemCount',
              type: 'number',
              defaultValue: 0,
              description: 'How many items are in the cart.'
            },
            {
              kind: 'add_action',
              ref: 'checkout',
              surfaceRef: 'cart',
              name: 'Checkout',
              intent: 'pay for the cart'
            }
          ]
        }
      })
    ) as { refs: Record<string, string> };

    // Batch ops are an untyped record, so Zod never sees this condition. The
    // operator "gte" is not in the runtime vocabulary: the evaluator would fall
    // through to `false` and the rule would silently never fire.
    const malformed = {
      kind: 'add_action_rule',
      surfaceRef: 'cart',
      actionId: scaffold.refs.checkout,
      category: 'validation',
      description: 'Cart must not be empty.',
      condition: { left: 'cart.itemCount', operator: 'gte', right: 1 },
      effect: { type: 'block_action', reason: 'Cart is empty', description: 'Stop.' }
    };

    const dry = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          dryRun: true,
          operations: [{ ...malformed, surfaceId: scaffold.refs.cart, surfaceRef: undefined }]
        }
      })
    ) as { ok: boolean; validation?: { valid: boolean; errors?: string[] } };
    expect(dry.ok).toBe(false);
    expect(dry.validation?.errors?.some((e) => e.includes('unknown operator "gte"'))).toBe(true);

    // And the same batch is refused on commit, so dry-run and write agree.
    const written = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [{ ...malformed, surfaceId: scaffold.refs.cart, surfaceRef: undefined }]
        }
      })
    ) as { ok: boolean };
    expect(written.ok).toBe(false);
    const persisted = await repo.get(created.id as never);
    expect(persisted?.surfaces[0]?.actions[0]?.rules ?? []).toHaveLength(0);
    await server.close();
  });

  it('apply_batch resolves sharedWith entries through refs created earlier in the batch', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: {
          name: 'Shared state refs',
          description: 'Verifies same-batch shared state reference resolution.'
        }
      })
    ) as { id: string };

    const result = await client.callTool({
      name: 'apply_batch',
      arguments: {
        featureId: created.id,
        operations: [
          {
            kind: 'add_surface',
            ref: 'entry',
            name: 'Entry',
            type: 'screen',
            description: 'Entry screen that owns the shared state.'
          },
          {
            kind: 'add_surface',
            ref: 'results',
            name: 'Results',
            type: 'screen',
            description: 'Results screen that shares the state.'
          },
          {
            kind: 'add_state_definition',
            surfaceRef: 'entry',
            path: 'audit.status',
            type: 'enum',
            defaultValue: 'idle',
            enumValues: ['idle', 'running', 'done'],
            description: 'Current audit workflow status.',
            sharedWith: ['results']
          }
        ]
      }
    });

    const ack = parseTextContent(result) as { refs: Record<string, string> };
    const persisted = await repo.get(created.id as never);
    const state = persisted?.surfaces[0]?.stateDefinitions[0];
    expect(state?.sharedWith).toEqual([ack.refs.results]);
    await server.close();
  });

  it('apply_batch dryRun validates and scores without saving', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Dry run demo', description: 'Validates dry-run batch behavior.' }
      })
    ) as { id: string };

    const before = await repo.get(created.id as never);
    const result = await client.callTool({
      name: 'apply_batch',
      arguments: {
        featureId: created.id,
        dryRun: true,
        operations: [
          {
            kind: 'add_surface',
            ref: 'screen',
            name: 'Screen',
            type: 'screen',
            description: 'Screen used by the dry-run action.'
          },
          {
            kind: 'add_action',
            ref: 'go',
            surfaceRef: 'screen',
            name: 'Go',
            intent: 'Run the action.'
          },
          {
            kind: 'add_effect',
            surfaceRef: 'screen',
            actionRef: 'go',
            effect: {
              type: 'show_message',
              message: 'Done',
              description: 'Shows completion feedback after the action runs.'
            }
          }
        ]
      }
    });

    const output = parseTextContent(result) as {
      ok: true;
      dryRun: true;
      refs: Record<string, string>;
      validation: { valid: true };
      maturity: { percentage: number };
    };
    expect(output.ok).toBe(true);
    expect(output.dryRun).toBe(true);
    expect(output.validation.valid).toBe(true);
    expect(output.maturity.percentage).toBeGreaterThan(0);
    expect(Object.keys(output.refs).sort()).toEqual(['go', 'screen']);

    const after = await repo.get(created.id as never);
    expect(after).toEqual(before);
    await server.close();
  });

  it('apply_batch dryRun returns a commitToken that commits the batch without resending ops', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Commit token', description: 'Validates dry-run commit tokens.' }
      })
    ) as { id: string };

    const dry = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          dryRun: true,
          operations: [
            {
              kind: 'add_surface',
              ref: 'screen',
              name: 'Screen',
              type: 'screen',
              description: 'Screen used by the commit-token test.'
            },
            {
              kind: 'add_action',
              ref: 'go',
              surfaceRef: 'screen',
              name: 'Go',
              intent: 'Run the action.'
            }
          ]
        }
      })
    ) as { ok: boolean; dryRun: true; commitToken?: string };
    expect(dry.ok).toBe(true);
    expect(typeof dry.commitToken).toBe('string');
    // The dry-run saved nothing.
    expect((await repo.get(created.id as never))?.surfaces).toHaveLength(0);

    // Commit with ONLY the token — no operations, no featureId resent.
    const committed = parseTextContent(
      await client.callTool({ name: 'apply_batch', arguments: { commit: dry.commitToken } })
    ) as { ok: boolean; committed?: boolean; appliedCount: number };
    expect(committed.ok).toBe(true);
    expect(committed.committed).toBe(true);
    expect(committed.appliedCount).toBe(2);

    const persisted = await repo.get(created.id as never);
    expect(persisted?.surfaces).toHaveLength(1);
    expect(persisted?.surfaces[0]?.actions).toHaveLength(1);

    // Tokens are single-use: replaying the same token now fails.
    const replay = await client.callTool({
      name: 'apply_batch',
      arguments: { commit: dry.commitToken }
    });
    const rr = replay as { isError: boolean; content: { text: string }[] };
    expect(rr.isError).toBe(true);
    expect(rr.content[0]?.text).toMatch(/dryRun/);
    await server.close();
  });

  it('apply_batch commit by token keeps the ids the dry run returned', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Stable refs', description: 'Validates dry-run ids survive the commit.' }
      })
    ) as { id: string };
    const operations = [
      {
        kind: 'add_surface',
        ref: 'screen',
        name: 'Screen',
        type: 'screen',
        description: 'Screen used by the stable-refs test.'
      },
      { kind: 'add_action', ref: 'go', surfaceRef: 'screen', name: 'Go', intent: 'Run the action.' }
    ];
    type BatchResult = { ok: boolean; refs: Record<string, string>; commitToken?: string };
    const dryRun = async (): Promise<BatchResult> =>
      parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: { featureId: created.id, dryRun: true, operations }
        })
      ) as BatchResult;

    const dry = await dryRun();
    expect(dry.ok).toBe(true);

    // A second dry run of the same ops is a new proposal: it mints new ids.
    const again = await dryRun();
    expect(again.refs.screen).not.toBe(dry.refs.screen);
    expect(again.refs.go).not.toBe(dry.refs.go);

    // Committing the FIRST token saves the ids the first dry run announced,
    // even though the generator has moved on since.
    const committed = parseTextContent(
      await client.callTool({ name: 'apply_batch', arguments: { commit: dry.commitToken } })
    ) as BatchResult;
    expect(committed.ok).toBe(true);
    expect(committed.refs).toEqual(dry.refs);

    const persisted = await repo.get(created.id as never);
    expect(String(persisted?.surfaces[0]?.id)).toBe(dry.refs.screen);
    expect(String(persisted?.surfaces[0]?.actions[0]?.id)).toBe(dry.refs.go);
    await server.close();
  });

  it('apply_batch commit re-mints only a dry-run id the feature gained in between', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Taken id', description: 'Validates the replay collision fallback.' }
      })
    ) as { id: string };
    type BatchResult = { ok: boolean; refs: Record<string, string>; commitToken?: string };
    const dry = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          dryRun: true,
          operations: [
            {
              kind: 'add_surface',
              ref: 'screen',
              name: 'Screen',
              type: 'screen',
              description: 'Screen used by the collision test.'
            },
            { kind: 'add_action', ref: 'go', surfaceRef: 'screen', name: 'Go', intent: 'Run it.' }
          ]
        }
      })
    ) as BatchResult;

    // Someone else lands a surface carrying the very id the dry run announced.
    const current = (await repo.get(created.id as never))!;
    await repo.save({
      ...current,
      surfaces: [
        {
          id: dry.refs.screen as never,
          name: 'Intruder',
          type: 'screen',
          description: 'Saved between the dry run and the commit.',
          stateDefinitions: [],
          actions: [],
          rules: [],
          invariants: [],
          transitions: []
        }
      ]
    });

    const committed = parseTextContent(
      await client.callTool({ name: 'apply_batch', arguments: { commit: dry.commitToken } })
    ) as BatchResult;
    expect(committed.ok).toBe(true);
    // The taken slot gets a fresh id; the slot after it still replays.
    expect(committed.refs.screen).not.toBe(dry.refs.screen);
    expect(committed.refs.go).toBe(dry.refs.go);

    const surfaceIds = (await repo.get(created.id as never))!.surfaces.map((s) => String(s.id));
    expect(new Set(surfaceIds).size).toBe(2);
    await server.close();
  });

  it('apply_batch rejects a bogus commit token with a re-run-the-dry-run hint', async () => {
    const { client, server } = await setup();
    const result = await client.callTool({
      name: 'apply_batch',
      arguments: { commit: 'not-a-real-token' }
    });
    const r = result as { isError: boolean; content: { text: string }[] };
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toMatch(/dryRun/);
    expect(r.content[0]?.text).toMatch(/Unknown or expired/i);
    await server.close();
  });

  it('apply_batch dryRun reports typed default suggestions without saving', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: {
          name: 'Bad defaults',
          description: 'Validates default value type suggestions.'
        }
      })
    ) as { id: string };

    const result = await client.callTool({
      name: 'apply_batch',
      arguments: {
        featureId: created.id,
        dryRun: true,
        operations: [
          {
            kind: 'add_surface',
            ref: 'screen',
            name: 'Screen',
            type: 'screen',
            description: 'Screen used by the invalid default test.'
          },
          {
            kind: 'add_state_definition',
            surfaceRef: 'screen',
            path: 'app.isReady',
            type: 'boolean',
            defaultValue: 'false',
            description: 'Whether the application is ready.'
          }
        ]
      }
    });

    const output = parseTextContent(result) as {
      ok: false;
      validation: { valid: false; errors: readonly string[] };
      maturity: null;
    };
    expect(output.ok).toBe(false);
    expect(output.validation.valid).toBe(false);
    expect(output.validation.errors.join('\n')).toContain('Use false instead of "false"');
    expect(output.maturity).toBeNull();

    const persisted = await repo.get(created.id as never);
    expect(persisted?.surfaces).toHaveLength(0);
    await server.close();
  });

  it('apply_batch folds an int type synonym onto number so a counter default of 0 is valid', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Counter', description: 'A feature with an integer counter.' }
      })
    ) as { id: string };

    const result = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            {
              kind: 'add_surface',
              ref: 'screen',
              name: 'Screen',
              type: 'screen',
              description: 'Screen holding the counter.'
            },
            {
              kind: 'add_state_definition',
              surfaceRef: 'screen',
              path: 'counter.value',
              type: 'int',
              defaultValue: 0,
              description: 'How many times the counter has advanced.'
            }
          ]
        }
      })
    ) as { ok: boolean };
    expect(result.ok).toBe(true);

    const persisted = await repo.get(created.id as never);
    // The `int` synonym is folded to the canonical `number` type.
    expect(persisted?.surfaces[0]?.stateDefinitions[0]?.type).toBe('number');
    expect(persisted?.surfaces[0]?.stateDefinitions[0]?.defaultValue).toBe(0);
    await server.close();
  });

  it('folds an int parameter type the same way it folds an int state type', async () => {
    // Parameters took the six canonical types alone, so `type:"int"` bounced off
    // the Zod enum while the identical value worked on a state path. A real
    // build modelled its integer inputs as states with `add` expressions to get
    // around it, which is a worse model written to satisfy a validator.
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Basket', description: 'Holds a quantity the caller supplies.' }
      })
    ) as { id: string };

    const result = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            {
              kind: 'add_surface',
              ref: 'screen',
              name: 'Screen',
              type: 'screen',
              description: 'Screen holding the basket.'
            },
            {
              kind: 'add_action',
              ref: 'add',
              surfaceRef: 'screen',
              name: 'Add lines',
              intent: 'Add a number of lines to the basket.',
              description: 'Adds a number of lines to the basket.'
            },
            {
              kind: 'add_parameter',
              surfaceRef: 'screen',
              actionRef: 'add',
              name: 'quantity',
              type: 'int',
              required: true,
              defaultValue: 0,
              description: 'How many lines to add.'
            }
          ]
        }
      })
    ) as { ok: boolean };
    expect(result.ok).toBe(true);

    const persisted = await repo.get(created.id as never);
    const parameter = persisted?.surfaces[0]?.actions[0]?.parameters[0];
    expect(parameter?.type).toBe('number');
    expect(parameter?.defaultValue).toBe(0);
    await server.close();
  });

  it('reports a clear error when a scenario expectedAssertion omits its path', async () => {
    const { client, server } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Assert shape', description: 'Validates assertion shape errors.' }
      })
    ) as { id: string };

    const result = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          dryRun: true,
          operations: [
            {
              kind: 'add_surface',
              ref: 'screen',
              name: 'Screen',
              type: 'screen',
              description: 'Screen used by the assertion-shape test.'
            },
            {
              kind: 'add_action',
              ref: 'act',
              surfaceRef: 'screen',
              name: 'Do It',
              intent: 'Perform the action under test.'
            },
            {
              kind: 'add_scenario',
              surfaceRef: 'screen',
              actionRef: 'act',
              name: 'Bad assertion',
              description: 'Uses the rule-condition shape by mistake.',
              expectedStatus: 'success',
              // Wrong shape: rule-condition {left, operator, right} instead of
              // {path, operator, value, description}. `path` ends up undefined.
              expectedAssertions: [{ left: 'counter.value', operator: 'equals', right: 0 }]
            }
          ]
        }
      })
    ) as { ok: boolean; validation: { valid: boolean; errors: readonly string[] } };
    expect(result.ok).toBe(false);
    expect(result.validation.errors.join('\n')).toContain('is missing a "path"');
    await server.close();
  });

  it('takes actionRef inside a scenario step, for an action minted in the same batch', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Flow', description: 'Validates step refs in one batch.' }
      })
    ) as { id: string };

    const result = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            { kind: 'add_surface', ref: 'screen', name: 'Screen', type: 'screen', description: 'Screen carrying the flow.' },
            { kind: 'add_action', ref: 'first', surfaceRef: 'screen', name: 'Open', intent: 'Open the basket.' },
            { kind: 'add_action', ref: 'second', surfaceRef: 'screen', name: 'Pay', intent: 'Pay the basket.' },
            {
              kind: 'add_scenario',
              surfaceRef: 'screen',
              actionRef: 'second',
              name: 'Open then pay',
              description: 'Replays the opening step before paying.',
              expectedStatus: 'success',
              steps: [{ actionRef: 'first', surfaceRef: 'screen', description: 'Open the basket first.' }]
            }
          ]
        }
      })
    ) as { ok: boolean; refs: Record<string, string> };
    expect(result.ok).toBe(true);

    const persisted = await repo.get(created.id as never);
    const step = persisted?.surfaces[0]?.actions[1]?.scenarios?.[0]?.steps?.[0];
    expect(step?.actionId).toBe(result.refs.first);
    expect(step?.surfaceId).toBe(result.refs.screen);
    await server.close();
  });

  it('wires a declared emittedEvent so it fires: the handler cascades', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Emits', description: 'Validates that a declaration emits.' }
      })
    ) as { id: string };

    const result = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            { kind: 'add_surface', ref: 'screen', name: 'Screen', type: 'screen', description: 'Screen carrying the emitter.' },
            { kind: 'add_event', name: 'basket.opened', description: 'The basket was opened.' },
            {
              kind: 'add_action',
              ref: 'open',
              surfaceRef: 'screen',
              name: 'Open',
              intent: 'Open the basket.',
              emittedEvents: ['basket.opened']
            }
          ]
        }
      })
    ) as { ok: boolean };
    expect(result.ok).toBe(true);

    const persisted = await repo.get(created.id as never);
    const effects = persisted?.surfaces[0]?.actions[0]?.effects ?? [];
    expect(effects.filter((e) => e.type === 'emit_event' && String(e.event) === 'basket.opened')).toHaveLength(1);
    await server.close();
  });
});
