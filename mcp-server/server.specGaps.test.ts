import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { storefrontFeature } from '../src/features/behavior-model/testing';
import { parseTextContent, setup } from './__tests__/serverTestKit';

describe('MCP server', () => {
  describe('get_spec_gaps', () => {
    type Gap = {
      severity: 'critical' | 'recommended';
      entityType: 'feature' | 'surface' | 'action';
      entityId: string;
      entityName: string;
      reason: string;
      suggestedFix: string;
    };

    const callGaps = async (client: Client, featureId: string): Promise<readonly Gap[]> => {
      const result = await client.callTool({
        name: 'get_spec_gaps',
        arguments: { featureId }
      });
      return (parseTextContent(result) as { gaps: readonly Gap[] }).gaps;
    };

    it('flags every expectedActions entry without a matching Action as critical', async () => {
      const { client, server } = await setup();
      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: {
            name: 'Dashboard',
            description: 'Feature used to verify expected action gaps.'
          }
        })
      ) as { id: string };

      await client.callTool({
        name: 'set_expected_actions',
        arguments: {
          featureId: created.id,
          expectedActions: ['filter results', 'detail view']
        }
      });

      const gaps = await callGaps(client, created.id);
      const expectedGaps = gaps.filter(
        (g) => g.severity === 'critical' && g.entityType === 'feature'
      );
      expect(expectedGaps.length).toBeGreaterThanOrEqual(2);
      const reasons = expectedGaps.map((g) => g.reason).join('|');
      expect(reasons).toMatch(/filter results/);
      expect(reasons).toMatch(/detail view/);
      await server.close();
    });

    it('flags a Surface with zero stateDefinitions as critical', async () => {
      const { client, server } = await setup();
      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: {
            name: 'Empty surface',
            description: 'Feature used to verify empty-surface gap detection.'
          }
        })
      ) as { id: string };

      const addedSurface = parseTextContent(
        await client.callTool({
          name: 'add_surface',
          arguments: {
            featureId: created.id,
            name: 'Catalog',
            type: 'screen',
            description: 'Catalog surface intentionally starts without state.'
          }
        })
      ) as { id: string };

      const gaps = await callGaps(client, created.id);
      const surfaceGaps = gaps.filter(
        (g) =>
          g.severity === 'critical' && g.entityType === 'surface' && g.entityId === addedSurface.id
      );
      expect(surfaceGaps).toHaveLength(1);
      expect(surfaceGaps[0]!.suggestedFix).toMatch(/state path/i);
      await server.close();
    });

    it('flags a destructive Action without a scenario as critical, and clears it once a scenario covers the path', async () => {
      const { client, server } = await setup();
      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: {
            name: 'Destructive',
            description: 'Feature used to verify destructive action gaps.'
          }
        })
      ) as { id: string };

      const surface = parseTextContent(
        await client.callTool({
          name: 'add_surface',
          arguments: {
            featureId: created.id,
            name: 'Account',
            type: 'screen',
            description: 'Account management screen for destructive action testing.'
          }
        })
      ) as { id: string };

      await client.callTool({
        name: 'add_state_definition',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          path: 'account.exists',
          type: 'boolean',
          defaultValue: true,
          description: 'Whether the account currently exists.'
        }
      });

      const action = parseTextContent(
        await client.callTool({
          name: 'add_action',
          arguments: {
            featureId: created.id,
            surfaceId: surface.id,
            name: 'Delete account',
            intent: 'Permanently destroy the account record.',
            roles: ['destructive']
          }
        })
      ) as { id: string };

      // Add a benign effect so the unrelated "no effects" critical gap goes away.
      await client.callTool({
        name: 'add_effect',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          actionId: action.id,
          effect: {
            type: 'show_message',
            message: 'Account deleted',
            tone: 'info',
            description: 'Confirms account deletion to the user.'
          }
        }
      });

      const before = await callGaps(client, created.id);
      const destructiveBefore = before.filter(
        (g) =>
          g.severity === 'critical' &&
          g.entityType === 'action' &&
          g.entityId === action.id &&
          /destructive/i.test(g.reason)
      );
      expect(destructiveBefore).toHaveLength(1);

      await client.callTool({
        name: 'add_scenario',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          actionId: action.id,
          name: 'Deletes an existing account',
          description: 'Covers the successful deletion path for an existing account.',
          stateOverrides: [{ path: 'account.exists', value: true }]
        }
      });

      const after = await callGaps(client, created.id);
      const destructiveAfter = after.filter(
        (g) =>
          g.entityType === 'action' && g.entityId === action.id && /destructive/i.test(g.reason)
      );
      expect(destructiveAfter).toHaveLength(0);
      await server.close();
    });

    it('flags an async Action whose only scenario covers the happy path as a recommended gap', async () => {
      const { client, server } = await setup();
      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: {
            name: 'Async',
            description: 'Feature used to verify async action gap detection.'
          }
        })
      ) as { id: string };

      const surface = parseTextContent(
        await client.callTool({
          name: 'add_surface',
          arguments: {
            featureId: created.id,
            name: 'Search',
            type: 'screen',
            description: 'Search screen that triggers asynchronous loading.'
          }
        })
      ) as { id: string };

      await client.callTool({
        name: 'add_state_definition',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          path: 'search.query',
          type: 'string',
          defaultValue: '',
          description: 'Search text entered by the user.'
        }
      });

      const action = parseTextContent(
        await client.callTool({
          name: 'add_action',
          arguments: {
            featureId: created.id,
            surfaceId: surface.id,
            name: 'Fetch results',
            intent: 'Hit the API and render results.',
            roles: ['async']
          }
        })
      ) as { id: string };

      await client.callTool({
        name: 'add_effect',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          actionId: action.id,
          effect: {
            type: 'show_message',
            message: 'Searching…',
            description: 'Shows that the search request has started.'
          }
        }
      });

      // Happy-path scenario only, no `loading` or `error` paths touched.
      await client.callTool({
        name: 'add_scenario',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          actionId: action.id,
          name: 'Returns results',
          description: 'Covers the successful search results path.',
          stateOverrides: [{ path: 'search.query', value: 'hat' }]
        }
      });

      const gaps = await callGaps(client, created.id);
      const asyncGap = gaps.filter(
        (g) =>
          g.severity === 'recommended' &&
          g.entityType === 'action' &&
          g.entityId === action.id &&
          /async/i.test(g.reason)
      );
      expect(asyncGap).toHaveLength(1);
      await server.close();
    });

    it('returns an empty gaps list once every critical and recommended gap is resolved', async () => {
      const { client, server } = await setup();
      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: {
            name: 'Complete',
            description: 'Feature used to verify a gap-free minimal model.'
          }
        })
      ) as { id: string };

      const surface = parseTextContent(
        await client.callTool({
          name: 'add_surface',
          arguments: {
            featureId: created.id,
            name: 'Main',
            type: 'screen',
            description: 'Main screen for the complete gap test.'
          }
        })
      ) as { id: string };

      await client.callTool({
        name: 'add_state_definition',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          path: 'main.ready',
          type: 'boolean',
          defaultValue: false,
          description: 'Whether the main prompt is ready.'
        }
      });

      const action = parseTextContent(
        await client.callTool({
          name: 'add_action',
          arguments: {
            featureId: created.id,
            surfaceId: surface.id,
            name: 'Acknowledge',
            intent: 'Acknowledge the prompt.'
          }
        })
      ) as { id: string };

      await client.callTool({
        name: 'add_effect',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          actionId: action.id,
          effect: {
            type: 'show_message',
            message: 'Acknowledged',
            description: 'Shows acknowledgement feedback to the user.'
          }
        }
      });

      // A scenario that runs the action successfully, so no branch of it is
      // left without one.
      await client.callTool({
        name: 'add_scenario',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          actionId: action.id,
          name: 'Acknowledges the prompt',
          description: 'Covers the successful acknowledgement.',
          expectedStatus: 'success'
        }
      });

      // Record an implementation status entry so the "no ImplementationStatus
      // entry" recommendation clears.
      await client.callTool({
        name: 'report_implementation_status',
        arguments: {
          featureId: created.id,
          actionId: action.id,
          foundEntities: [
            {
              entityType: 'action',
              entityId: action.id,
              locations: [{ file: 'src/Acknowledge.ts', line: 1 }]
            }
          ]
        }
      });

      const gaps = await callGaps(client, created.id);
      expect(gaps).toEqual([]);
      await server.close();
    });
  });

  it('dry_run_simulate runs the deterministic simulator and returns the result', async () => {
    const { client, server } = await setup();
    const result = await client.callTool({
      name: 'dry_run_simulate',
      arguments: {
        featureId: storefrontFeature.id,
        surfaceId: 'seed-shop-catalog',
        actionId: 'seed-shop-cap-add-to-cart',
        snapshot: { product: { stock: 0 }, cart: { itemCount: 0, subtotal: 0 } },
        parameters: { quantity: 1 }
      }
    });
    const sim = parseTextContent(result) as { status: string };
    expect(sim.status).toBe('blocked');
    await server.close();
  });

  it('add_constant + update_constant + remove_constant round-trip through the repository', async () => {
    const { client, server, repo } = await setup();

    const added = parseTextContent(
      await client.callTool({
        name: 'add_constant',
        arguments: {
          featureId: storefrontFeature.id,
          name: 'freeShippingThreshold',
          description: 'Order subtotal above which shipping is free.',
          value: 50
        }
      })
    ) as { ok: true; id: string };
    expect(added.ok).toBe(true);

    const afterAdd = await repo.get(storefrontFeature.id);
    const constant = afterAdd?.constants?.find((c) => c.id === added.id);
    expect(constant?.name).toBe('freeShippingThreshold');
    expect(constant?.value).toBe(50);

    await client.callTool({
      name: 'update_constant',
      arguments: { featureId: storefrontFeature.id, constantId: added.id, value: 75 }
    });
    const afterUpdate = await repo.get(storefrontFeature.id);
    expect(afterUpdate?.constants?.find((c) => c.id === added.id)?.value).toBe(75);

    await client.callTool({
      name: 'remove_constant',
      arguments: { featureId: storefrontFeature.id, constantId: added.id }
    });
    const afterRemove = await repo.get(storefrontFeature.id);
    expect(afterRemove?.constants?.some((c) => c.id === added.id)).toBe(false);
    await server.close();
  });

  it('rejects an expression that references an undeclared constant, accepts it once declared', async () => {
    const { client, server } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Const refs', description: 'Verifies constant reference integrity.' }
      })
    ) as { id: string };

    // Build a surface + a boolean state + a rule whose condition compares the
    // state against a constant that does NOT exist yet. The batch must fail
    // reference integrity (dangling const), proving the write-time guard fires.
    const danglingBatch = {
      featureId: created.id,
      dryRun: true,
      operations: [
        {
          kind: 'add_surface',
          ref: 'main',
          name: 'Main',
          type: 'screen',
          description: 'Main screen for constant reference testing.'
        },
        {
          kind: 'add_state_definition',
          surfaceRef: 'main',
          path: 'cart.items',
          type: 'number',
          defaultValue: 0,
          description: 'Item count in the cart.'
        },
        {
          kind: 'add_action',
          ref: 'go',
          surfaceRef: 'main',
          name: 'Checkout',
          intent: 'Attempt checkout when the cart is under the cap.'
        },
        {
          kind: 'add_action_rule',
          surfaceRef: 'main',
          actionRef: 'go',
          rule: {
            category: 'permissions',
            condition: {
              left: 'cart.items',
              operator: 'greater_than',
              right: { kind: 'const', name: 'maxItems' }
            },
            description: 'Blocks checkout when the cart exceeds the maximum.',
            effect: {
              type: 'block_action',
              reason: 'Cart is over the maximum.',
              description: 'Rejects checkout above the cap.'
            }
          }
        }
      ]
    };

    const dangling = parseTextContent(
      await client.callTool({ name: 'apply_batch', arguments: danglingBatch })
    ) as { ok: boolean; validation: { valid: boolean; errors?: readonly string[] } };
    expect(dangling.ok).toBe(false);
    expect(dangling.validation.errors?.some((e) => /undeclared constant "maxItems"/.test(e))).toBe(
      true
    );

    // Now declare the constant in the same batch: the reference resolves and
    // validation passes.
    const withConstant = {
      ...danglingBatch,
      operations: [
        { kind: 'add_constant', name: 'maxItems', description: 'Maximum cart size.', value: 20 },
        ...danglingBatch.operations
      ]
    };
    const ok = parseTextContent(
      await client.callTool({ name: 'apply_batch', arguments: withConstant })
    ) as { ok: boolean };
    expect(ok.ok).toBe(true);
    await server.close();
  });

  it('add_action_rule accepts a list-mutation effect (append_to_list), not just the 6-type subset', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'List rule', description: 'Verifies rules can carry list effects.' }
      })
    ) as { id: string };

    // Surface + an array-typed state path + an action to hang the rule on.
    const batch = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            {
              kind: 'add_surface',
              ref: 'log',
              name: 'Log',
              type: 'screen',
              description: 'Screen that accumulates log entries.'
            },
            {
              kind: 'add_state_definition',
              surfaceRef: 'log',
              path: 'log.entries',
              type: 'array',
              defaultValue: [],
              description: 'Accumulated log entries.'
            },
            {
              kind: 'add_action',
              ref: 'record',
              surfaceRef: 'log',
              name: 'Record',
              intent: 'Append an entry to the log.'
            }
          ]
        }
      })
    ) as { ok: boolean; refs: Record<string, string> };
    expect(batch.ok).toBe(true);

    // The rule the 6-type allowlist used to reject.
    const result = await client.callTool({
      name: 'add_action_rule',
      arguments: {
        featureId: created.id,
        surfaceId: batch.refs.log,
        actionId: batch.refs.record,
        rule: {
          category: 'data',
          description: 'Always append an entry when the action runs.',
          effect: {
            type: 'append_to_list',
            path: 'log.entries',
            item: 'entry',
            description: 'Adds one entry to the log list.'
          }
        }
      }
    });
    const ack = parseTextContent(result) as { ok: true; id: string };
    expect(ack.ok).toBe(true);
    const persisted = await repo.get(created.id as never);
    const rule = persisted?.surfaces[0]?.actions[0]?.rules[0];
    expect((rule?.effect as { type?: string })?.type).toBe('append_to_list');
    await server.close();
  });

  it('add_effect onBlocked:true appends to onBlockedEffects, not the success-path effects', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Blocked fallback', description: 'Verifies onBlockedEffects authoring.' }
      })
    ) as { id: string };

    const batch = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            {
              kind: 'add_surface',
              ref: 'main',
              name: 'Main',
              type: 'screen',
              description: 'Main screen for the blocked-fallback test.'
            },
            {
              kind: 'add_action',
              ref: 'go',
              surfaceRef: 'main',
              name: 'Submit',
              intent: 'Submit the form.'
            }
          ]
        }
      })
    ) as { ok: boolean; refs: Record<string, string> };
    expect(batch.ok).toBe(true);

    const result = await client.callTool({
      name: 'add_effect',
      arguments: {
        featureId: created.id,
        surfaceId: batch.refs.main,
        actionId: batch.refs.go,
        onBlocked: true,
        effect: {
          type: 'show_message',
          message: 'Submission was blocked.',
          tone: 'warning',
          description: 'Tells the user their submission was rejected.'
        }
      }
    });
    const ack = parseTextContent(result) as { ok: true; id: string };
    expect(ack.ok).toBe(true);

    const action = (await repo.get(created.id as never))?.surfaces[0]?.actions[0];
    expect(action?.effects ?? []).toHaveLength(0);
    expect(action?.onBlockedEffects ?? []).toHaveLength(1);
    expect((action?.onBlockedEffects?.[0] as { type?: string })?.type).toBe('show_message');
    expect(action?.onBlockedEffects?.[0]?.id).toBe(ack.id);
    await server.close();
  });

  it('add_parameter persists a resourceId link to a declared resource', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: {
          name: 'Param resource',
          description: 'Verifies parameter resourceId authoring.'
        }
      })
    ) as { id: string };
    const batch = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            { kind: 'add_surface', ref: 's', name: 'S', type: 'screen', description: 'A screen.' },
            {
              kind: 'add_resource',
              ref: 'res',
              resource: {
                name: 'Users',
                description: 'User records store.',
                kind: 'relational_db',
                provider: 'postgres',
                scope: 'cloud',
                sensitivity: 'confidential',
                containsPii: true,
                accessMode: 'read_write'
              }
            },
            { kind: 'add_action', ref: 'a', surfaceRef: 's', name: 'Save', intent: 'Save input.' }
          ]
        }
      })
    ) as { refs: Record<string, string> };
    await client.callTool({
      name: 'add_parameter',
      arguments: {
        featureId: created.id,
        surfaceId: batch.refs.s,
        actionId: batch.refs.a,
        name: 'email',
        type: 'email',
        required: true,
        description: 'The user email being captured.',
        resourceId: batch.refs.res
      }
    });
    const param = (await repo.get(created.id as never))?.surfaces[0]?.actions[0]?.parameters[0];
    expect(param?.resourceId).toBe(batch.refs.res);
    await server.close();
  });

  it('rejects a parameter resourceId that does not resolve to a declared resource', async () => {
    const { client, server } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Dangling res', description: 'Verifies dangling resourceId is caught.' }
      })
    ) as { id: string };
    const setup2 = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            { kind: 'add_surface', ref: 's', name: 'S', type: 'screen', description: 'A screen.' },
            { kind: 'add_action', ref: 'a', surfaceRef: 's', name: 'Save', intent: 'Save input.' }
          ]
        }
      })
    ) as { refs: Record<string, string> };
    const result = await client.callTool({
      name: 'add_parameter',
      arguments: {
        featureId: created.id,
        surfaceId: setup2.refs.s,
        actionId: setup2.refs.a,
        name: 'email',
        type: 'email',
        required: true,
        description: 'The user email being captured.',
        resourceId: 'ghost-resource'
      }
    });
    const r = result as { isError?: boolean; content: { text: string }[] };
    expect(r.content[0]?.text).toMatch(/resourceId "ghost-resource" does not resolve/);
    await server.close();
  });

  it('update_project sets and clears domainId', async () => {
    const { client, server } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_project',
        arguments: { name: 'Domained', description: 'Project for domainId authoring test.' }
      })
    ) as { id: string };

    await client.callTool({
      name: 'update_project',
      arguments: { projectId: created.id, domainId: 'dom-1' }
    });
    const withDomain = parseTextContent(
      await client.callTool({ name: 'get_project', arguments: { projectId: created.id } })
    ) as { domainId?: string };
    expect(withDomain.domainId).toBe('dom-1');

    await client.callTool({
      name: 'update_project',
      arguments: { projectId: created.id, domainId: null }
    });
    const cleared = parseTextContent(
      await client.callTool({ name: 'get_project', arguments: { projectId: created.id } })
    ) as { domainId?: string };
    expect(cleared.domainId).toBeUndefined();
    await server.close();
  });

  it('core features: declare, assign (at most one), group, and warn end-to-end', async () => {
    const { client, server } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_project',
        arguments: {
          name: 'Core FX',
          description: 'Project for core-feature authoring test.',
          features: [
            { name: 'Login', description: 'Sign-in flow.' },
            { name: 'Notes', description: 'Note taking.' }
          ]
        }
      })
    ) as { id: string; features: { name: string; id: string }[] };
    const loginId = created.features.find((f) => f.name === 'Login')!.id;

    // Declare a core feature (value normalized lowercase).
    const declared = parseTextContent(
      await client.callTool({
        name: 'declare_core_feature',
        arguments: { projectId: created.id, value: 'Auth', description: 'Sign-in and sessions.' }
      })
    ) as { coreFeatures: { value: string; description: string }[] };
    expect(declared.coreFeatures).toEqual([
      { value: 'auth', description: 'Sign-in and sessions.' }
    ]);

    // Assign, then re-assign: at most one core tag survives.
    await client.callTool({
      name: 'set_feature_core',
      arguments: { featureId: loginId, value: 'auth' }
    });
    const reassigned = parseTextContent(
      await client.callTool({
        name: 'set_feature_core',
        arguments: { featureId: loginId, value: 'billing' }
      })
    ) as { tags: { type: string; value: string }[] };
    expect(reassigned.tags.filter((t) => t.type === 'core')).toEqual([
      { type: 'core', value: 'billing' }
    ]);

    // Clear with null.
    const cleared = parseTextContent(
      await client.callTool({
        name: 'set_feature_core',
        arguments: { featureId: loginId, value: null }
      })
    ) as { tags: { type: string; value: string }[] };
    expect(cleared.tags.some((t) => t.type === 'core')).toBe(false);

    // Assign back to the declared value; the aggregate groups it, no warnings.
    await client.callTool({
      name: 'set_feature_core',
      arguments: { featureId: loginId, value: 'auth' }
    });
    const agg = parseTextContent(
      await client.callTool({ name: 'get_project_aggregate', arguments: { projectId: created.id } })
    ) as {
      coreFeatureGroups: { value: string; features: { name: string }[] }[];
      coreFeatureUncategorized: { name: string }[];
      coreFeatureWarnings: { kind: string }[];
    };
    expect(
      agg.coreFeatureGroups.find((g) => g.value === 'auth')?.features.map((f) => f.name)
    ).toEqual(['Login']);
    expect(agg.coreFeatureUncategorized.map((f) => f.name)).toEqual(['Notes']);
    expect(agg.coreFeatureWarnings).toEqual([]);

    // Removing the registry entry leaves the member tagged: a soft undeclared warning.
    await client.callTool({
      name: 'remove_core_feature',
      arguments: { projectId: created.id, value: 'auth' }
    });
    const agg2 = parseTextContent(
      await client.callTool({ name: 'get_project_aggregate', arguments: { projectId: created.id } })
    ) as { coreFeatures: unknown[]; coreFeatureWarnings: { kind: string }[] };
    expect(agg2.coreFeatures).toEqual([]);
    expect(agg2.coreFeatureWarnings.map((w) => w.kind)).toEqual(['undeclared']);

    await server.close();
  });

  it('add_transition with actionId lands on the action, not the surface', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: {
          name: 'Action transition',
          description: 'Verifies action-level transition authoring.'
        }
      })
    ) as { id: string };
    const batch = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            {
              kind: 'add_surface',
              ref: 'home',
              name: 'Home',
              type: 'screen',
              description: 'Home screen.'
            },
            {
              kind: 'add_surface',
              ref: 'next',
              name: 'Next',
              type: 'screen',
              description: 'Next screen.'
            },
            {
              kind: 'add_action',
              ref: 'go',
              surfaceRef: 'home',
              name: 'Go',
              intent: 'Advance to Next.'
            }
          ]
        }
      })
    ) as { refs: Record<string, string> };

    const result = await client.callTool({
      name: 'add_transition',
      arguments: {
        featureId: created.id,
        surfaceId: batch.refs.home,
        actionId: batch.refs.go,
        target: batch.refs.next,
        description: 'Go advances the user to the Next screen.'
      }
    });
    const ack = parseTextContent(result) as { ok: true; id: string };
    expect(ack.ok).toBe(true);

    const persisted = await repo.get(created.id as never);
    const home = persisted?.surfaces.find((s) => s.id === batch.refs.home);
    const action = home?.actions[0];
    // Landed on the action's transitions[], not the surface's.
    expect(home?.transitions ?? []).toHaveLength(0);
    expect(action?.transitions ?? []).toHaveLength(1);
    expect(String(action?.transitions?.[0]?.target)).toBe(batch.refs.next);
    expect(action?.transitions?.[0]?.id).toBe(ack.id);
    await server.close();
  });

  it('create_project with features creates + attaches described features in one round-trip', async () => {
    const { client, server } = await setup();
    const result = await client.callTool({
      name: 'create_project',
      arguments: {
        name: 'Pinnacle',
        description: 'Outdoor trip planning project.',
        features: [
          { name: 'Trip Planner', description: 'Plan routes, dates, and itinerary steps.' },
          { name: 'Gear Locker', description: 'Track reusable equipment and packing needs.' }
        ]
      }
    });
    const ack = parseTextContent(result) as {
      ok: true;
      id: string;
      features?: readonly { name: string; id: string }[];
    };
    expect(ack.ok).toBe(true);
    expect(ack.features).toHaveLength(2);
    expect(ack.features?.[0]?.name).toBe('Trip Planner');
    expect(ack.features?.[1]?.name).toBe('Gear Locker');
    // Verify attachment: get_project returns featureIds containing both.
    const projectResult = await client.callTool({
      name: 'get_project',
      arguments: { projectId: ack.id }
    });
    const project = parseTextContent(projectResult) as { featureIds: readonly string[] };
    expect(project.featureIds).toHaveLength(2);
    expect(project.featureIds).toContain(ack.features?.[0]?.id);
    expect(project.featureIds).toContain(ack.features?.[1]?.id);
    await server.close();
  });

  it('list_features filters by projectId when provided', async () => {
    const { client, server } = await setup();
    // Project A has the seed feature attached + a new feature; Project B has a different feature.
    const newFeatureA = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'A-only', description: 'Feature only attached to Project A.' }
      })
    ) as { id: string };
    const newFeatureB = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'B-only', description: 'Feature only attached to Project B.' }
      })
    ) as { id: string };
    const projectA = parseTextContent(
      await client.callTool({
        name: 'create_project',
        arguments: { name: 'A', description: 'Project A for filter testing.' }
      })
    ) as { id: string };
    const projectB = parseTextContent(
      await client.callTool({
        name: 'create_project',
        arguments: { name: 'B', description: 'Project B for filter testing.' }
      })
    ) as { id: string };
    await client.callTool({
      name: 'add_feature_to_project',
      arguments: { projectId: projectA.id, featureId: newFeatureA.id }
    });
    await client.callTool({
      name: 'add_feature_to_project',
      arguments: { projectId: projectB.id, featureId: newFeatureB.id }
    });
    // Filtered: only A's feature.
    const filtered = parseTextContent(
      await client.callTool({
        name: 'list_features',
        arguments: { projectId: projectA.id }
      })
    ) as readonly { id: string; name: string }[];
    expect(filtered.map((f) => f.name).sort()).toEqual(['A-only']);
    // Unfiltered: every feature in the repo (seed + both new).
    const all = parseTextContent(
      await client.callTool({ name: 'list_features', arguments: {} })
    ) as readonly { id: string }[];
    expect(all.length).toBeGreaterThanOrEqual(3);
    await server.close();
  });

  it('apply_batch returns a structured failure (not a thrown error) when validation fails', async () => {
    // Validation failure should land as `{ok:false, validation, refs}` so
    // the agent can introspect what would have been minted and iterate.
    // Previously the throw became a flat error string that lost the refs.
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: {
          name: 'Structured Failure Demo',
          description: 'Exercises structured validation failure behavior.'
        }
      })
    ) as { id: string };
    // Reference an undeclared state path so reference-integrity rejects.
    const result = await client.callTool({
      name: 'apply_batch',
      arguments: {
        featureId: created.id,
        operations: [
          {
            kind: 'add_surface',
            ref: 'home',
            name: 'Home',
            type: 'screen',
            description: 'Entry screen for the failure demo.'
          },
          {
            kind: 'add_action',
            ref: 'go',
            surfaceRef: 'home',
            name: 'Go',
            intent: 'Refs an undeclared path so validation fails.'
          },
          {
            kind: 'add_action_rule',
            surfaceRef: 'home',
            actionRef: 'go',
            rule: {
              category: 'permissions',
              condition: { left: 'undeclared.path', operator: 'is_true' },
              description: 'Blocks when an undeclared path is true.',
              effect: {
                type: 'block_action',
                reason: 'no',
                description: 'Rejects the action for the validation demo.'
              }
            }
          }
        ]
      }
    });
    const ack = parseTextContent(result) as {
      ok: boolean;
      appliedCount: number;
      refs: Record<string, string>;
      validation: { valid: boolean; errors?: readonly string[] };
      hint?: string;
    };
    expect(ack.ok).toBe(false);
    expect(ack.appliedCount).toBe(0);
    expect(ack.validation.valid).toBe(false);
    expect(ack.validation.errors).toBeDefined();
    expect(Object.keys(ack.refs).sort()).toEqual(['go', 'home']);
    expect(ack.hint).toMatch(/dryRun: true/);
    // Validation errors are op-attributed: each error referencing a freshly-
    // minted entity id gets prefixed with `op[N] (kind):` so the agent knows
    // exactly which op to fix on retry. The bad rule landed on op index 2.
    expect(ack.validation.errors?.some((e) => e.startsWith('op[2] (add_action_rule):'))).toBe(true);
    // Repository state is unchanged: the failed batch was rolled back.
    const persisted = await repo.get(created.id as never);
    expect(persisted?.surfaces).toEqual([]);
    await server.close();
  });

  it('apply_batch resolves expectedTransitionRef on add_scenario against same-batch refs', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: {
          name: 'Transition Ref Test',
          description: 'Verifies same-batch transition reference resolution.'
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
            ref: 'home',
            name: 'Home',
            type: 'screen',
            description: 'Starting screen for transition testing.'
          },
          {
            kind: 'add_surface',
            ref: 'next',
            name: 'Next',
            type: 'screen',
            description: 'Destination screen for transition testing.'
          },
          {
            kind: 'add_action',
            ref: 'go',
            surfaceRef: 'home',
            name: 'Go',
            intent: 'Move to the Next surface.'
          },
          {
            kind: 'add_effect',
            surfaceRef: 'home',
            actionRef: 'go',
            effect: {
              type: 'transition_surface',
              targetRef: 'next',
              description: 'Moves the user to the destination screen.'
            }
          },
          {
            kind: 'add_scenario',
            surfaceRef: 'home',
            actionRef: 'go',
            name: 'Lands on Next',
            description: 'Successful action should navigate to the Next screen.',
            expectedStatus: 'success',
            expectedTransitionRef: 'next'
          }
        ]
      }
    });
    const ack = parseTextContent(result) as {
      ok: true;
      refs: Record<string, string>;
    };
    expect(ack.ok).toBe(true);
    // The scenario's expectedTransition should now be the same surfaceId as
    // the "next" ref minted earlier in the batch.
    const persisted = await repo.get(created.id as never);
    const scenario = persisted?.surfaces[0]?.actions[0]?.scenarios?.[0];
    expect(scenario?.expectedTransition).toBe(ack.refs.next);
    await server.close();
  });
});
