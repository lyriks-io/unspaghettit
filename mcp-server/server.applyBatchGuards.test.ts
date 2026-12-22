import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { InMemoryFeatureRepository } from '../src/features/behavior-model/testing';
import { buildServer } from './server';
import { fixedIds, parseTextContent, resetIds, setup } from './__tests__/serverTestKit';

describe('MCP server', () => {
  describe('apply_batch scenarios block', () => {
    type ScenariosBlock = {
      scope: 'touched' | 'feature';
      run: number;
      passed: number;
      failed: readonly {
        scenarioId: string;
        name: string;
        surfaceId: string;
        actionId: string;
        actionName: string;
        expectedStatus: string | null;
        actualStatus: string;
        firstFailingStep?: number;
        reason: string;
      }[];
      truncated?: boolean;
    };
    type BatchAnswer = {
      ok: boolean;
      refs: Record<string, string>;
      scenarios?: ScenariosBlock;
      commitToken?: string;
      committed?: boolean;
    };

    // A counter with two actions, each carrying one scenario: Increment expects
    // count to land on 1, Reset expects it to land on 0.
    const counterFeature = async (client: Client) => {
      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: { name: 'Counter', description: 'A counter used to test batch answers.' }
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
                ref: 'screen',
                name: 'Counter screen',
                type: 'screen',
                description: 'Shows the counter.'
              },
              {
                kind: 'add_state_definition',
                ref: 'count',
                surfaceRef: 'screen',
                path: 'count',
                type: 'number',
                defaultValue: 0,
                description: 'The current count.'
              },
              {
                kind: 'add_action',
                ref: 'increment',
                surfaceRef: 'screen',
                name: 'Increment',
                intent: 'Add one to the count.'
              },
              {
                kind: 'add_effect',
                ref: 'plusOne',
                surfaceRef: 'screen',
                actionRef: 'increment',
                effect: {
                  type: 'set_state',
                  path: 'count',
                  value: {
                    kind: 'add',
                    left: { kind: 'state', path: 'count' },
                    right: { kind: 'literal', value: 1 }
                  },
                  description: 'Adds one to the count.'
                }
              },
              {
                kind: 'add_scenario',
                ref: 'incrementScenario',
                surfaceRef: 'screen',
                actionRef: 'increment',
                name: 'Count lands on one',
                description: 'Incrementing from zero yields one.',
                expectedStatus: 'success',
                expectedAssertions: [
                  {
                    path: 'count',
                    operator: 'equals',
                    value: 1,
                    description: 'The count is one.'
                  }
                ]
              },
              {
                kind: 'add_action',
                ref: 'reset',
                surfaceRef: 'screen',
                name: 'Reset',
                intent: 'Put the count back to zero.'
              },
              {
                kind: 'add_effect',
                surfaceRef: 'screen',
                actionRef: 'reset',
                effect: {
                  type: 'set_state',
                  path: 'count',
                  value: { kind: 'literal', value: 0 },
                  description: 'Puts the count back to zero.'
                }
              },
              {
                kind: 'add_scenario',
                ref: 'resetScenario',
                surfaceRef: 'screen',
                actionRef: 'reset',
                name: 'Count lands on zero',
                description: 'Resetting from seven yields zero.',
                stateOverrides: [{ path: 'count', value: 7 }],
                expectedStatus: 'success',
                expectedAssertions: [
                  {
                    path: 'count',
                    operator: 'equals',
                    value: 0,
                    description: 'The count is zero.'
                  }
                ]
              }
            ]
          }
        })
      ) as BatchAnswer;
      return { featureId: created.id, built };
    };

    // Increment now adds two, which its scenario (expecting one) no longer accepts.
    const breakIncrement = (refs: Record<string, string>) => ({
      kind: 'update_effect',
      surfaceId: refs.screen,
      actionId: refs.increment,
      effectId: refs.plusOne,
      patch: {
        value: {
          kind: 'add',
          left: { kind: 'state', path: 'count' },
          right: { kind: 'literal', value: 2 }
        }
      }
    });

    it('a direct apply that declares state runs the whole feature and reports it green', async () => {
      const { client, server } = await setup();
      const { built } = await counterFeature(client);
      expect(built.ok).toBe(true);
      expect(built.scenarios).toEqual({ scope: 'feature', run: 2, passed: 2, failed: [] });
      await server.close();
    });

    it('a dry run that breaks an expected value names the failing scenario, and nothing is saved', async () => {
      const { client, server, repo } = await setup();
      const { featureId, built } = await counterFeature(client);
      const before = await repo.get(featureId as never);

      const dry = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: { featureId, dryRun: true, operations: [breakIncrement(built.refs)] }
        })
      ) as BatchAnswer;

      // The batch is valid: a failing scenario is information, not a rejection.
      expect(dry.ok).toBe(true);
      expect(typeof dry.commitToken).toBe('string');
      expect(dry.scenarios).toEqual({
        scope: 'touched',
        run: 1,
        passed: 0,
        failed: [
          {
            scenarioId: built.refs.incrementScenario,
            name: 'Count lands on one',
            surfaceId: built.refs.screen,
            actionId: built.refs.increment,
            actionName: 'Increment',
            expectedStatus: 'success',
            actualStatus: 'success',
            reason: '1/1 assertion did not hold: count equals 1, read 2'
          }
        ]
      });
      expect(await repo.get(featureId as never)).toEqual(before);

      // The commit answers the same question about what it saves.
      const committed = parseTextContent(
        await client.callTool({ name: 'apply_batch', arguments: { commit: dry.commitToken } })
      ) as BatchAnswer;
      expect(committed.ok).toBe(true);
      expect(committed.committed).toBe(true);
      expect(committed.scenarios).toEqual(dry.scenarios);
      await server.close();
    });

    it("an untouched action's scenarios are not run", async () => {
      const { client, server } = await setup();
      const { featureId, built } = await counterFeature(client);

      // Only Reset is edited: Increment's scenario stays out of the run.
      const renamed = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            dryRun: true,
            operations: [
              {
                kind: 'update_action',
                surfaceId: built.refs.screen,
                actionId: built.refs.reset,
                intent: 'Put the count back to zero, whatever it was.'
              }
            ]
          }
        })
      ) as BatchAnswer;
      expect(renamed.scenarios).toEqual({ scope: 'touched', run: 1, passed: 1, failed: [] });

      // Prose alone touches no action at all.
      const prose = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            dryRun: true,
            operations: [{ kind: 'add_acceptance_criterion', title: 'The count never goes negative' }]
          }
        })
      ) as BatchAnswer;
      expect(prose.ok).toBe(true);
      expect(prose.scenarios).toEqual({ scope: 'touched', run: 0, passed: 0, failed: [] });
      await server.close();
    });

    it('a state-definition change runs the whole feature', async () => {
      const { client, server } = await setup();
      const { featureId, built } = await counterFeature(client);

      // Starting from 5, Increment lands on 6; Reset overrides its own start.
      const dry = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            dryRun: true,
            operations: [
              {
                kind: 'update_state_definition',
                surfaceId: built.refs.screen,
                stateDefinitionId: built.refs.count,
                defaultValue: 5
              }
            ]
          }
        })
      ) as BatchAnswer;
      expect(dry.ok).toBe(true);
      expect(dry.scenarios?.scope).toBe('feature');
      expect(dry.scenarios?.run).toBe(2);
      expect(dry.scenarios?.passed).toBe(1);
      expect(dry.scenarios?.failed.map((f) => f.name)).toEqual(['Count lands on one']);
      await server.close();
    });

    it('an invalid batch carries no scenarios block', async () => {
      const { client, server } = await setup();
      const { featureId, built } = await counterFeature(client);
      const dry = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            dryRun: true,
            operations: [
              {
                kind: 'add_effect',
                surfaceId: built.refs.screen,
                actionId: built.refs.increment,
                effect: { type: 'not_a_real_effect', description: 'Rejected by validation.' }
              }
            ]
          }
        })
      ) as BatchAnswer;
      expect(dry.ok).toBe(false);
      expect(dry.scenarios).toBeUndefined();
      await server.close();
    });
  });

  describe('apply_batch expectedUpdatedAt: refusing to overwrite what changed since it was read', () => {
    type Answer = {
      ok: boolean;
      conflict?: boolean;
      dryRun?: boolean;
      committed?: boolean;
      featureId?: string;
      expectedUpdatedAt?: string;
      currentUpdatedAt?: string;
      changedSince?: readonly string[];
      changedSinceTotal?: number;
      errors?: readonly string[];
      previousUpdatedAt?: string;
      updatedAt?: string;
      refs?: Record<string, string>;
      commitToken?: string;
    };

    // Every write needs its own stamp here: under the fixed clock of `setup` two
    // writers would stamp the feature identically and no conflict could be seen.
    const setupTicking = async () => {
      resetIds();
      const start = Date.parse('2026-05-09T00:00:00.000Z');
      let ticks = 0;
      const repo = new InMemoryFeatureRepository();
      const server = buildServer(repo, {
        ids: fixedIds,
        clock: () => new Date(start + 1000 * ticks++).toISOString()
      });
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: 'test-client', version: '0.0.0' });
      await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
      const batch = async (args: Record<string, unknown>) =>
        parseTextContent(await client.callTool({ name: 'apply_batch', arguments: args })) as Answer;

      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: { name: 'Footsteps', description: 'What a step sounds like.' }
        })
      ) as { id: string };
      const featureId = created.id;
      const built = await batch({
        featureId,
        operations: [
          { kind: 'add_surface', ref: 'shore', name: 'Shore', type: 'custom', description: 'Where the player walks.' },
          { kind: 'add_action', ref: 'step', surfaceRef: 'shore', name: 'Take a step', intent: 'The player takes one step.' }
        ]
      });
      expect(built.ok).toBe(true);
      const refs = built.refs!;

      // The other writer: adds a scenario to the action, with no guard of its own.
      const otherWriterAddsScenario = (name: string) =>
        batch({
          featureId,
          operations: [
            {
              kind: 'add_scenario',
              ref: 'theirs',
              surfaceId: refs.shore,
              actionId: refs.step,
              name,
              description: 'Authored by the other agent.'
            }
          ]
        });
      const rewriteIntent = (intent: string) => [
        { kind: 'update_action', surfaceId: refs.shore, actionId: refs.step, intent }
      ];
      const intentOf = async () =>
        (await repo.get(featureId as never))!.surfaces[0]!.actions[0]!.intent;

      return { client, server, repo, batch, featureId, refs, readAt: built.updatedAt!, otherWriterAddsScenario, rewriteIntent, intentOf };
    };

    it('direct apply: refuses, names what changed, applies nothing, then chains on the stamps it answers', async () => {
      const t = await setupTicking();
      const theirs = await t.otherWriterAddsScenario('Wading is louder');
      expect(theirs.ok).toBe(true);

      const refused = await t.batch({
        featureId: t.featureId,
        expectedUpdatedAt: t.readAt,
        operations: t.rewriteIntent('Overwritten blind.')
      });

      expect(refused).toMatchObject({
        ok: false,
        conflict: true,
        expectedUpdatedAt: t.readAt,
        currentUpdatedAt: theirs.updatedAt,
        // Only the scenario moved: the action it hangs under keeps its own stamp.
        changedSince: [`scenario:${theirs.refs!.theirs}`],
        changedSinceTotal: 1
      });
      expect(refused.errors).toHaveLength(1);
      expect(refused.errors![0]).toContain('re-read');
      expect(refused.errors![0]).toContain('rebase');
      expect(await t.intentOf()).toBe('The player takes one step.');
      expect((await t.repo.get(t.featureId as never))!.updatedAt).toBe(theirs.updatedAt);

      // Rebased on the current stamp, it lands, and says what it was applied on.
      const landed = await t.batch({
        featureId: t.featureId,
        expectedUpdatedAt: refused.currentUpdatedAt,
        operations: t.rewriteIntent('The player takes one careful step.')
      });
      expect(landed.ok).toBe(true);
      expect(landed.previousUpdatedAt).toBe(theirs.updatedAt);
      expect(Date.parse(landed.updatedAt!)).toBeGreaterThan(Date.parse(landed.previousUpdatedAt!));

      // Chained without a read in between.
      const chained = await t.batch({
        featureId: t.featureId,
        expectedUpdatedAt: landed.updatedAt,
        operations: t.rewriteIntent('The player takes one very careful step.')
      });
      expect(chained).toMatchObject({ ok: true, previousUpdatedAt: landed.updatedAt });
      await t.server.close();
    });

    it('without the argument nothing is checked, exactly as before', async () => {
      const t = await setupTicking();
      const theirs = await t.otherWriterAddsScenario('Wading is louder');

      const blind = await t.batch({ featureId: t.featureId, operations: t.rewriteIntent('Written blind.') });

      expect(blind.ok).toBe(true);
      expect(blind.conflict).toBeUndefined();
      expect(blind.previousUpdatedAt).toBe(theirs.updatedAt);
      expect(await t.intentOf()).toBe('Written blind.');
      await t.server.close();
    });

    it('dry run: refuses without a token, and a guarded dry run answers the stamp it ran on', async () => {
      const t = await setupTicking();
      const theirs = await t.otherWriterAddsScenario('Wading is louder');

      const refused = await t.batch({
        featureId: t.featureId,
        dryRun: true,
        expectedUpdatedAt: t.readAt,
        operations: t.rewriteIntent('Overwritten blind.')
      });
      expect(refused).toMatchObject({ ok: false, conflict: true, currentUpdatedAt: theirs.updatedAt });
      expect(refused.commitToken).toBeUndefined();
      expect(refused.dryRun).toBeUndefined();

      const fresh = await t.batch({
        featureId: t.featureId,
        dryRun: true,
        expectedUpdatedAt: theirs.updatedAt,
        operations: t.rewriteIntent('A careful step.')
      });
      expect(fresh).toMatchObject({
        ok: true,
        dryRun: true,
        // Nothing was saved, so both stamps are the one the feature still carries.
        previousUpdatedAt: theirs.updatedAt,
        updatedAt: theirs.updatedAt
      });
      expect(fresh.commitToken).toBeTruthy();
      expect(await t.intentOf()).toBe('The player takes one step.');
      await t.server.close();
    });

    it('commit by token: re-checks the stamp of its dry run, and an explicit stamp wins', async () => {
      const t = await setupTicking();
      const dry = await t.batch({
        featureId: t.featureId,
        dryRun: true,
        expectedUpdatedAt: t.readAt,
        operations: t.rewriteIntent('Committed later.')
      });
      expect(dry.commitToken).toBeTruthy();

      // Another writer slips in between the dry run and its commit.
      const theirs = await t.otherWriterAddsScenario('Wading is louder');
      const refused = await t.batch({ commit: dry.commitToken });
      expect(refused).toMatchObject({
        ok: false,
        conflict: true,
        expectedUpdatedAt: t.readAt,
        currentUpdatedAt: theirs.updatedAt,
        changedSince: [`scenario:${theirs.refs!.theirs}`]
      });
      expect(await t.intentOf()).toBe('The player takes one step.');
      // The token was consumed by the refusal, like by any other outcome.
      const again = (await t.client.callTool({
        name: 'apply_batch',
        arguments: { commit: dry.commitToken }
      })) as { isError?: boolean };
      expect(again.isError).toBe(true);

      // A caller that looked at what moved and still wants its batch says so:
      // the stamp passed with the commit replaces the one the token remembers.
      const second = await t.batch({
        featureId: t.featureId,
        dryRun: true,
        expectedUpdatedAt: theirs.updatedAt,
        operations: t.rewriteIntent('Committed after a look.')
      });
      const theirsAgain = await t.otherWriterAddsScenario('Mud muffles every step');
      const committed = await t.batch({
        commit: second.commitToken,
        expectedUpdatedAt: theirsAgain.updatedAt
      });
      expect(committed).toMatchObject({
        ok: true,
        committed: true,
        previousUpdatedAt: theirsAgain.updatedAt
      });
      expect(await t.intentOf()).toBe('Committed after a look.');

      // A token from an unguarded dry run commits as it always did.
      const unguarded = await t.batch({
        featureId: t.featureId,
        dryRun: true,
        operations: t.rewriteIntent('Unguarded.')
      });
      await t.otherWriterAddsScenario('Ice cracks under a run');
      expect(await t.batch({ commit: unguarded.commitToken })).toMatchObject({ ok: true, committed: true });
      await t.server.close();
    });
  });

  describe('one state declared differently by two features', () => {
    it('warns the batch that declares it, and each feature reports it in its gaps', async () => {
      const { client, server } = await setup();
      const project = parseTextContent(
        await client.callTool({
          name: 'create_project',
          arguments: {
            name: 'Shop',
            description: 'A small shop.',
            features: [
              { name: 'Orders', description: 'Taking orders.' },
              { name: 'Invoices', description: 'Billing them.' }
            ]
          }
        })
      ) as { features: readonly { id: string }[] };
      const [ordersId, invoicesId] = project.features.map((f) => f.id) as [string, string];
      const declare = (featureId: string, type: string, defaultValue: unknown) =>
        client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            operations: [
              { kind: 'add_surface', ref: 's', name: 'Screen', type: 'custom', description: 'Where it happens.' },
              {
                kind: 'add_state_definition',
                surfaceRef: 's',
                path: 'order.total',
                type,
                defaultValue,
                description: 'The amount of the order.'
              }
            ]
          }
        });
      const first = parseTextContent(await declare(ordersId, 'number', 0)) as { warnings?: string[] };
      expect(first.warnings ?? []).toEqual([]);
      const second = parseTextContent(await declare(invoicesId, 'string', '')) as {
        ok: boolean;
        warnings?: string[];
      };
      expect(second.ok).toBe(true);
      expect(second.warnings?.join(' ')).toContain('State "order.total" is declared with different kinds of value');

      for (const featureId of [ordersId, invoicesId]) {
        const gaps = parseTextContent(
          await client.callTool({ name: 'get_spec_gaps', arguments: { featureId } })
        ) as { gaps: readonly { code: string; severity: string }[] };
        expect(gaps.gaps).toContainEqual(
          expect.objectContaining({ code: 'state:declaration-type-mismatch', severity: 'critical' })
        );
      }
      await server.close();
    });
  });

  describe('apply_batch relatedElsewhere: what the batch touches in other features', () => {
    type Row = { kind: string; id: string; name: string };
    type Answer = {
      ok: boolean;
      refs?: Record<string, string>;
      relatedElsewhere?: {
        statePaths: readonly {
          path: string;
          features: readonly {
            featureId: string;
            featureName: string;
            declares: boolean;
            readBy: readonly Row[];
            writtenBy: readonly Row[];
          }[];
        }[];
        truncated?: boolean;
      };
    };

    // Two features of one project that both name `species.mix`: the reef
    // rebalances it, the fishery reads it and writes it back.
    const island = async (client: Client) => {
      const project = parseTextContent(
        await client.callTool({
          name: 'create_project',
          arguments: {
            name: 'Island',
            description: 'Life on an island.',
            features: [
              { name: 'Reef', description: 'What lives on the reef.' },
              { name: 'Fishery', description: 'What the village catches.' },
              { name: 'Weather', description: 'What the sky does.' }
            ]
          }
        })
      ) as { id: string; features: readonly { id: string }[] };
      const [reefId, fisheryId, weatherId] = project.features.map((f) => f.id) as [
        string,
        string,
        string
      ];
      const batch = async (featureId: string, operations: readonly unknown[], extra = {}) =>
        parseTextContent(
          await client.callTool({
            name: 'apply_batch',
            arguments: { featureId, operations, ...extra }
          })
        ) as Answer;

      const reef = await batch(reefId, [
        { kind: 'add_surface', ref: 'reef', name: 'Reef', type: 'custom', description: 'The reef itself.' },
        {
          kind: 'add_state_definition',
          ref: 'mix',
          surfaceRef: 'reef',
          path: 'species.mix',
          type: 'number',
          defaultValue: 50,
          description: 'How mixed the species are.'
        },
        {
          kind: 'add_action',
          ref: 'rebalance',
          surfaceRef: 'reef',
          name: 'Rebalance the reef',
          intent: 'Shift the species mix.'
        },
        {
          kind: 'add_effect',
          ref: 'shift',
          surfaceRef: 'reef',
          actionRef: 'rebalance',
          effect: {
            type: 'set_state',
            path: 'species.mix',
            value: { kind: 'literal', value: 60 },
            description: 'Sets the mix.'
          }
        }
      ]);
      expect(reef.ok).toBe(true);

      const fishery = await batch(fisheryId, [
        { kind: 'add_surface', ref: 'boat', name: 'Boat', type: 'custom', description: 'The fishing boat.' },
        {
          kind: 'add_state_definition',
          ref: 'mix',
          surfaceRef: 'boat',
          path: 'species.mix',
          type: 'number',
          defaultValue: 50,
          description: 'The mix the village fishes in.'
        },
        {
          kind: 'add_action',
          ref: 'cast',
          surfaceRef: 'boat',
          name: 'Cast a net',
          intent: 'Catch what swims by.',
          requiredStates: ['species.mix']
        },
        {
          kind: 'add_action',
          ref: 'restock',
          surfaceRef: 'boat',
          name: 'Restock the lagoon',
          intent: 'Put fish back.'
        },
        {
          kind: 'add_effect',
          ref: 'putBack',
          surfaceRef: 'boat',
          actionRef: 'restock',
          effect: {
            type: 'set_state',
            path: 'species.mix',
            value: { kind: 'literal', value: 55 },
            description: 'Puts the mix back up.'
          }
        },
        {
          kind: 'add_surface_rule',
          ref: 'guard',
          surfaceRef: 'boat',
          rule: {
            category: 'validation',
            description: 'No fishing below a viable mix',
            condition: { left: 'species.mix', operator: 'lower_than', right: 10 },
            effect: { type: 'block_action', reason: 'The lagoon is too thin.', description: 'Blocks the cast.' }
          }
        }
      ]);
      expect(fishery.ok).toBe(true);

      // A third feature of the same project that shares no path at all.
      const weather = await batch(weatherId, [
        { kind: 'add_surface', ref: 'sky', name: 'Sky', type: 'custom', description: 'The sky.' },
        {
          kind: 'add_state_definition',
          ref: 'wind',
          surfaceRef: 'sky',
          path: 'weather.wind',
          type: 'number',
          defaultValue: 0,
          description: 'How hard it blows.'
        }
      ]);
      expect(weather.ok).toBe(true);

      return { batch, reefId, fisheryId, reefRefs: reef.refs!, fisheryRefs: fishery.refs! };
    };

    it('names the other features that declare, read or write the paths the batch touched', async () => {
      const { client, server } = await setup();
      const t = await island(client);

      const answer = await t.batch(t.reefId, [
        {
          kind: 'update_effect',
          surfaceId: t.reefRefs.reef,
          actionId: t.reefRefs.rebalance,
          effectId: t.reefRefs.shift,
          patch: { value: { kind: 'literal', value: 70 } }
        }
      ]);

      expect(answer.ok).toBe(true);
      const related = answer.relatedElsewhere!;
      expect(related.truncated).toBeUndefined();
      expect(related.statePaths.map((p) => p.path)).toEqual(['species.mix']);
      const features = related.statePaths[0]!.features;
      // The fishery only: the weather feature shares no path, and the reef
      // itself is not its own neighbour.
      expect(features).toHaveLength(1);
      expect(features[0]).toMatchObject({
        featureId: t.fisheryId,
        featureName: 'Fishery',
        declares: true
      });
      expect(features[0]!.readBy).toEqual([
        { kind: 'action', id: t.fisheryRefs.cast, name: 'Cast a net' },
        { kind: 'surface_rule', id: t.fisheryRefs.guard, name: 'No fishing below a viable mix' }
      ]);
      expect(features[0]!.writtenBy).toEqual([
        { kind: 'action', id: t.fisheryRefs.restock, name: 'Restock the lagoon' }
      ]);
      await server.close();
    });

    it('says it in the dry run and in the commit, and leaves it out when no path is shared', async () => {
      const { client, server } = await setup();
      const t = await island(client);
      const touchTheMix = [
        {
          kind: 'update_effect',
          surfaceId: t.reefRefs.reef,
          actionId: t.reefRefs.rebalance,
          effectId: t.reefRefs.shift,
          patch: { value: { kind: 'literal', value: 80 } }
        }
      ];

      const dry = (await t.batch(t.reefId, touchTheMix, { dryRun: true })) as Answer & {
        commitToken: string;
      };
      expect(dry.ok).toBe(true);
      expect(dry.relatedElsewhere!.statePaths[0]!.path).toBe('species.mix');

      const committed = parseTextContent(
        await client.callTool({ name: 'apply_batch', arguments: { commit: dry.commitToken } })
      ) as Answer & { committed?: boolean };
      expect(committed).toMatchObject({ ok: true, committed: true });
      expect(committed.relatedElsewhere!.statePaths[0]!.features[0]!.featureId).toBe(t.fisheryId);

      // A change that involves no state path at all: nothing to relate.
      const described = await t.batch(t.reefId, [
        {
          kind: 'update_surface',
          surfaceId: t.reefRefs.reef,
          description: 'The reef itself, seen from the shore.'
        }
      ]);
      expect(described.ok).toBe(true);
      expect(described.relatedElsewhere).toBeUndefined();

      // Editing an action is another matter, prose or not: the paths it reads
      // and writes are what its neighbours share, and it was touched.
      const reworded = await t.batch(t.reefId, [
        {
          kind: 'update_action',
          surfaceId: t.reefRefs.reef,
          actionId: t.reefRefs.rebalance,
          intent: 'Shift the species mix, gently.'
        }
      ]);
      expect(reworded.relatedElsewhere!.statePaths.map((p) => p.path)).toEqual(['species.mix']);

      // A feature no project claims has no siblings, so no block either.
      const lone = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: { name: 'Lone', description: 'Belongs to no project.' }
        })
      ) as { id: string };
      const alone = await t.batch(lone.id, [
        { kind: 'add_surface', ref: 'only', name: 'Only', type: 'custom', description: 'The only surface.' },
        {
          kind: 'add_state_definition',
          ref: 'mix',
          surfaceRef: 'only',
          path: 'species.mix',
          type: 'number',
          defaultValue: 1,
          description: 'The same path, in no project.'
        }
      ]);
      expect(alone.ok).toBe(true);
      expect(alone.relatedElsewhere).toBeUndefined();
      await server.close();
    });
  });

  describe('apply_batch: every minted id and every state rename in the answer', () => {
    type Created = { op: number; kind: string; id: string; path?: string; key?: string };
    type Renamed = { from: string; to: string; stateDefinitionId: string; surfaceId: string; featureId: string };
    type Answer = {
      ok: boolean;
      refs: Record<string, string>;
      created: readonly Created[];
      renamed?: readonly Renamed[];
      commitToken?: string;
    };

    const newFeature = async (client: Client) => {
      const project = parseTextContent(
        await client.callTool({
          name: 'create_project',
          arguments: {
            name: 'Island',
            description: 'A walk on an island.',
            features: [{ name: 'Tide', description: 'What the sea does.' }]
          }
        })
      ) as { id: string; features: readonly { id: string }[] };
      return { projectId: project.id, featureId: project.features[0]!.id };
    };
    const batch = async (client: Client, args: Record<string, unknown>) =>
      parseTextContent(await client.callTool({ name: 'apply_batch', arguments: args })) as Answer;

    // Only the surface and the action carry a ref: the rest is what agents
    // used to re-read the feature for.
    const operations = [
      { kind: 'add_surface', ref: 'shore', name: 'Shore', type: 'custom', description: 'Where the tide reaches.' },
      { kind: 'add_state_definition', surfaceRef: 'shore', path: 'tide.level', type: 'number', defaultValue: 0, description: 'How high the water is.' },
      { kind: 'add_action', ref: 'wait', surfaceRef: 'shore', name: 'Wait', intent: 'Let the tide come in.' },
      {
        kind: 'add_action_rule',
        surfaceRef: 'shore',
        actionRef: 'wait',
        rule: {
          category: 'validation',
          condition: { left: 'tide.level', operator: 'greater_than', right: 9 },
          description: 'No waiting once the shore is flooded.',
          effect: { type: 'block_action', reason: 'The shore is under water.', description: 'Blocks the wait.' }
        }
      },
      {
        kind: 'add_surface_invariant',
        surfaceRef: 'shore',
        name: 'Level never negative',
        description: 'The water level is never below zero.',
        condition: { left: 'tide.level', operator: 'greater_or_equal', right: 0 },
        message: 'The tide cannot go below zero.'
      },
      { kind: 'add_event', name: 'tide.turned', description: 'The tide changed direction.' },
      { kind: 'add_acceptance_criterion', title: 'The tide never floods the path' }
    ];

    it('lists what every add op created, ref or not, the same way in the dry run and the commit', async () => {
      const { client, server, repo } = await setup();
      const { featureId } = await newFeature(client);

      const dry = await batch(client, { featureId, dryRun: true, operations });
      expect(dry.ok).toBe(true);
      const committed = await batch(client, { commit: dry.commitToken });
      expect(committed.ok).toBe(true);

      // Refs are unchanged: only the ops that carried one.
      expect(Object.keys(committed.refs).sort()).toEqual(['shore', 'wait']);
      expect(committed.created).toEqual(dry.created);
      expect(committed.renamed).toBeUndefined();

      const feature = (await repo.get(featureId as never))!;
      const surface = feature.surfaces[0]!;
      const action = surface.actions[0]!;
      expect(committed.created).toEqual([
        { op: 0, kind: 'surface', id: String(surface.id), key: `surface:${surface.id}` },
        {
          op: 1,
          kind: 'state_definition',
          id: String(surface.stateDefinitions[0]!.id),
          path: 'tide.level',
          key: 'state:tide.level'
        },
        { op: 2, kind: 'action', id: String(action.id), key: `action:${action.id}` },
        { op: 3, kind: 'action_rule', id: String(action.rules[0]!.id), key: `rule:${action.rules[0]!.id}` },
        {
          op: 4,
          kind: 'surface_invariant',
          id: String(surface.invariants[0]!.id),
          key: `surface_invariant:${surface.invariants[0]!.id}`
        },
        { op: 5, kind: 'event', id: String(feature.events![0]!.id), key: 'event:tide.turned' },
        {
          op: 6,
          kind: 'acceptance_criterion',
          id: String(feature.acceptanceCriteria![0]!.id),
          key: `criterion:${feature.acceptanceCriteria![0]!.id}`
        }
      ]);
      await server.close();
    });

    it('a direct apply and a refused batch carry it too', async () => {
      const { client, server } = await setup();
      const { featureId } = await newFeature(client);

      const direct = await batch(client, { featureId, operations: operations.slice(0, 2) });
      expect(direct.ok).toBe(true);
      expect(direct.created.map((c) => c.kind)).toEqual(['surface', 'state_definition']);

      // A second state on the same path is refused: the answer still says what
      // would have been minted, as `refs` always did.
      const refused = await batch(client, {
        featureId,
        operations: [
          { kind: 'add_state_definition', surfaceId: direct.refs.shore, path: 'tide.level', type: 'number', defaultValue: 0, description: 'Twice.' }
        ]
      });
      expect(refused.ok).toBe(false);
      expect(refused.created).toHaveLength(1);
      expect(refused.created[0]).toMatchObject({ op: 0, kind: 'state_definition', path: 'tide.level' });
      await server.close();
    });

    it('reports a state rename as index keys, and sync_from_index names where the old key went', async () => {
      const { client, server } = await setup();
      const { projectId, featureId } = await newFeature(client);
      const built = await batch(client, { featureId, operations: operations.slice(0, 3) });
      const stateId = built.created.find((c) => c.kind === 'state_definition')!.id;
      const shore = built.refs.shore!;

      const renamed = await batch(client, {
        featureId,
        operations: [
          { kind: 'update_state_definition', surfaceId: shore, stateDefinitionId: stateId, path: 'tide.depth' },
          { kind: 'update_state_definition', surfaceId: shore, stateDefinitionId: stateId, path: 'tide.height' }
        ]
      });
      expect(renamed.ok).toBe(true);
      expect(renamed.created).toEqual([]);
      // Two renames in one batch are one move, from where the index last saw it.
      expect(renamed.renamed).toEqual([
        { from: 'state:tide.level', to: 'state:tide.height', stateDefinitionId: stateId, surfaceId: shore, featureId }
      ]);

      type Orphan = { key: string; hint: string; renamedTo?: readonly string[] };
      const sync = parseTextContent(
        await client.callTool({
          name: 'sync_from_index',
          arguments: {
            projectId,
            index: {
              [`surface:${shore}`]: { status: 'implemented', file: 'shore.ts', line: 1, signature: 'export const shore' },
              'state:tide.level': { status: 'implemented', file: 'tide.ts', line: 1, signature: 'export const level' },
              'state:tide.depth': { status: 'implemented', file: 'tide.ts', line: 2, signature: 'export const depth' }
            }
          }
        })
      ) as { orphans: { entries: readonly Orphan[] } };
      const byKey = Object.fromEntries(sync.orphans.entries.map((o) => [o.key, o]));
      expect(byKey['state:tide.level']?.renamedTo).toEqual(['state:tide.height']);
      expect(byKey['state:tide.level']?.hint).toMatch(/renamed to `state:tide\.height`/);
      expect(byKey['state:tide.depth']?.renamedTo).toEqual(['state:tide.height']);
      await server.close();
    });

    it('says nothing about a rename the same batch undid', async () => {
      const { client, server } = await setup();
      const { featureId } = await newFeature(client);
      const built = await batch(client, { featureId, operations: operations.slice(0, 3) });
      const stateId = built.created.find((c) => c.kind === 'state_definition')!.id;
      const shore = built.refs.shore!;

      const undone = await batch(client, {
        featureId,
        dryRun: true,
        operations: [
          { kind: 'update_state_definition', surfaceId: shore, stateDefinitionId: stateId, path: 'tide.depth' },
          { kind: 'update_state_definition', surfaceId: shore, stateDefinitionId: stateId, path: 'tide.level' }
        ]
      });
      expect(undone.ok).toBe(true);
      expect(undone.renamed).toBeUndefined();

      await server.close();
    });
  });
});
