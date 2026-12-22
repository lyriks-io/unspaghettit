import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryFeatureRepository } from '../src/features/behavior-model/testing';
import { addOrderId, parseTextContent, setup } from './__tests__/serverTestKit';

describe('MCP server', () => {
  describe('acceptance criteria: standing, relations, index key', () => {
    type Ack = { ok: boolean; id?: string; refs?: Record<string, string>; warnings?: readonly string[] };
    type Criterion = {
      id: string;
      title: string;
      status?: string;
      relations?: readonly { kind: string; criterionId: string; featureId?: string; note?: string }[];
    };

    const footsteps = async (client: Client) => {
      const project = parseTextContent(
        await client.callTool({
          name: 'create_project',
          arguments: {
            name: 'Island',
            description: 'A walk on an island.',
            features: [{ name: 'Footsteps', description: 'What a step sounds like.' }]
          }
        })
      ) as { id: string; features: readonly { id: string }[] };
      const featureId = project.features[0]!.id;
      const built = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            operations: [
              {
                kind: 'add_surface',
                ref: 'shore',
                name: 'Shore',
                type: 'custom',
                description: 'Where the player walks.'
              },
              {
                kind: 'add_action',
                ref: 'step',
                surfaceRef: 'shore',
                name: 'Take a step',
                intent: 'The player takes one step.'
              },
              {
                kind: 'add_acceptance_criterion',
                ref: 'silent',
                title: 'Footsteps are silent in water'
              }
            ]
          }
        })
      ) as Ack;
      expect(built.ok).toBe(true);
      return { projectId: project.id, featureId, refs: built.refs! };
    };

    const criteriaOf = async (
      repo: InMemoryFeatureRepository,
      featureId: string
    ): Promise<Record<string, Criterion>> => {
      const feature = await repo.get(featureId as never);
      return Object.fromEntries(
        ((feature?.acceptanceCriteria ?? []) as unknown as Criterion[]).map((c) => [c.id, c])
      );
    };

    it('round-trips status and relations through the batch and the granular tools', async () => {
      const { client, server, repo } = await setup();
      const { featureId, refs } = await footsteps(client);

      // One batch adds the successor (pointing at the old one) and a second
      // successor that points at the first by ref, then marks the old one.
      const batch = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            operations: [
              {
                kind: 'add_acceptance_criterion',
                ref: 'shallow',
                title: 'Shallow water is audible',
                relations: [
                  { kind: 'supersedes', criterionId: refs.silent, note: 'Since the reef level.' }
                ]
              },
              {
                kind: 'add_acceptance_criterion',
                ref: 'wading',
                title: 'Wading is louder than walking',
                status: 'draft',
                relations: [{ kind: 'refines', criterionRef: 'shallow' }]
              },
              { kind: 'update_acceptance_criterion', criterionId: refs.silent, status: 'superseded' }
            ]
          }
        })
      ) as Ack;
      expect(batch.ok).toBe(true);
      // The old criterion is marked in the same batch: nothing to warn about.
      expect(batch.warnings).toBeUndefined();

      let stored = await criteriaOf(repo, featureId);
      expect(stored[refs.silent!]!.status).toBe('superseded');
      expect(stored[batch.refs!.shallow!]!.relations).toEqual([
        { kind: 'supersedes', criterionId: refs.silent, note: 'Since the reef level.' }
      ]);
      expect(stored[batch.refs!.wading!]).toMatchObject({
        status: 'draft',
        relations: [{ kind: 'refines', criterionId: batch.refs!.shallow }]
      });

      // Granular update: `relations: []` clears them, `status: null` clears it.
      const cleared = parseTextContent(
        await client.callTool({
          name: 'update_acceptance_criterion',
          arguments: {
            featureId,
            criterionId: batch.refs!.wading,
            patch: { relations: [], status: null }
          }
        })
      ) as Ack;
      expect(cleared.ok).toBe(true);
      stored = await criteriaOf(repo, featureId);
      // Cleared, and gone from the snapshot once it is serialized.
      expect(stored[batch.refs!.wading!]!.relations).toBeUndefined();
      expect(JSON.stringify(stored[batch.refs!.wading!])).not.toContain('relations');
      expect(stored[batch.refs!.wading!]!.status).toBeUndefined();
      await server.close();
    });

    it('refuses an unknown target, a self relation and a duplicate, and allows another feature', async () => {
      const { client, server } = await setup();
      const { featureId, refs } = await footsteps(client);
      const tryRelations = async (relations: readonly Record<string, unknown>[]) =>
        parseTextContent(
          await client.callTool({
            name: 'apply_batch',
            arguments: {
              featureId,
              dryRun: true,
              operations: [
                { kind: 'update_acceptance_criterion', criterionId: refs.silent, relations }
              ]
            }
          })
        ) as { ok: boolean; validation: { errors?: readonly string[] } };

      const unknown = await tryRelations([{ kind: 'supersedes', criterionId: 'nope' }]);
      expect(unknown.ok).toBe(false);
      expect(unknown.validation.errors!.join()).toContain('does not resolve');

      const self = await tryRelations([{ kind: 'refines', criterionId: refs.silent }]);
      expect(self.validation.errors!.join()).toContain('cannot be related to itself');

      const elsewhere = await tryRelations([
        { kind: 'supersedes', criterionId: 'nope', featureId: 'another-feature' }
      ]);
      expect(elsewhere.ok).toBe(true);

      const granular = (await client.callTool({
        name: 'add_acceptance_criterion',
        arguments: {
          featureId,
          criterion: {
            title: 'Twice the same',
            relations: [
              { kind: 'supersedes', criterionId: refs.silent },
              { kind: 'supersedes', criterionId: refs.silent }
            ]
          }
        }
      })) as { isError?: boolean; content: readonly { text: string }[] };
      expect(granular.isError).toBe(true);
      expect(granular.content[0]?.text).toContain('duplicate relation');
      await server.close();
    });

    it('warns when a criterion is superseded while still active, and never sets the status', async () => {
      const { client, server, repo } = await setup();
      const { featureId, refs } = await footsteps(client);

      const added = parseTextContent(
        await client.callTool({
          name: 'add_acceptance_criterion',
          arguments: {
            featureId,
            criterion: {
              title: 'Shallow water is audible',
              relations: [{ kind: 'supersedes', criterionId: refs.silent }]
            }
          }
        })
      ) as Ack;
      expect(added.ok).toBe(true);
      expect(added.warnings).toHaveLength(1);
      expect(added.warnings![0]).toContain(refs.silent);
      expect(added.warnings![0]).toContain('still active');
      // Authors decide: the old criterion was not touched.
      expect((await criteriaOf(repo, featureId))[refs.silent!]!.status).toBeUndefined();

      // The same advisory from a batch that writes criteria, and from get_spec_gaps.
      const batch = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            dryRun: true,
            operations: [
              { kind: 'update_acceptance_criterion', criterionId: added.id, given: 'ankle deep water' }
            ]
          }
        })
      ) as Ack;
      expect(batch.warnings).toHaveLength(1);

      const gaps = parseTextContent(
        await client.callTool({ name: 'get_spec_gaps', arguments: { featureId } })
      ) as { gaps: readonly { severity: string; entityType: string; entityId: string }[] };
      expect(gaps.gaps).toContainEqual(
        expect.objectContaining({
          severity: 'recommended',
          entityType: 'criterion',
          entityId: refs.silent
        })
      );

      // The index reads it as contested until the author marks it.
      const index = parseTextContent(
        await client.callTool({ name: 'get_feature', arguments: { featureId } })
      ) as {
        acceptanceCriteria: readonly {
          id: string;
          status: string;
          supersededBy: readonly string[];
          standing: string;
        }[];
      };
      expect(index.acceptanceCriteria.find((c) => c.id === refs.silent)).toEqual({
        id: refs.silent,
        title: 'Footsteps are silent in water',
        status: 'active',
        supersededBy: [added.id],
        standing: `active, but superseded by ${added.id}`
      });

      const marked = parseTextContent(
        await client.callTool({
          name: 'update_acceptance_criterion',
          arguments: { featureId, criterionId: refs.silent, patch: { status: 'superseded' } }
        })
      ) as Ack;
      expect(marked.warnings).toBeUndefined();
      const after = parseTextContent(
        await client.callTool({ name: 'get_feature', arguments: { featureId } })
      ) as { acceptanceCriteria: readonly { id: string; standing: string }[] };
      expect(after.acceptanceCriteria.find((c) => c.id === refs.silent)?.standing).toBe(
        `superseded by ${added.id}`
      );
      await server.close();
    });

    it('a batch that writes no criterion carries no standing warning', async () => {
      const { client, server } = await setup();
      const { featureId, refs } = await footsteps(client);
      await client.callTool({
        name: 'add_acceptance_criterion',
        arguments: {
          featureId,
          criterion: {
            title: 'Shallow water is audible',
            relations: [{ kind: 'supersedes', criterionId: refs.silent }]
          }
        }
      });
      const unrelated = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            dryRun: true,
            operations: [
              {
                kind: 'update_action',
                surfaceId: refs.shore,
                actionId: refs.step,
                intent: 'The player takes one step forward.'
              }
            ]
          }
        })
      ) as Ack;
      expect(unrelated.ok).toBe(true);
      expect(unrelated.warnings).toBeUndefined();
      await server.close();
    });

    it('sync_from_index answers a criteria block, and criterion entries move neither synced nor skipped', async () => {
      const { client, server } = await setup();
      const { projectId, featureId, refs } = await footsteps(client);
      const added = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            operations: [
              { kind: 'add_acceptance_criterion', ref: 'shallow', title: 'Shallow water is audible' },
              { kind: 'add_acceptance_criterion', ref: 'wading', title: 'Wading is louder' },
              { kind: 'add_acceptance_criterion', ref: 'mud', title: 'Mud muffles every step' }
            ]
          }
        })
      ) as Ack;
      const code = {
        [`surface:${refs.shore}`]: { status: 'implemented', file: 'shore.ts', line: 1, signature: 'export const shore' },
        [`action:${refs.step}`]: { status: 'implemented', file: 'step.ts', line: 1, signature: 'export const step' }
      };
      const at = '2026-09-20T10:00:00.000Z';
      const evidence = {
        [`criterion:${refs.silent}`]: {
          file: 'silent.test.ts',
          verification: { kind: 'unit', command: 'npx vitest run silent.test.ts', lastResult: { passed: true, at } }
        },
        [`criterion:${added.refs!.shallow}`]: {
          file: 'shallow.test.ts',
          verification: { kind: 'e2e', lastResult: { passed: false, at, summary: '2 of 6 clips too quiet' } }
        },
        [`criterion:${added.refs!.wading}`]: { verification: { kind: 'manual' } }
      };
      type SyncAnswer = {
        ok: boolean;
        synced: number;
        skipped: number;
        orphans: { total: number };
        criteria: {
          total: number;
          indexed: number;
          verified: number;
          failing: number;
          unverified: number;
          entries: readonly { criterionId: string; indexed: boolean; standing: string; file?: string }[];
          malformed: readonly { key: string }[];
        };
      };
      const sync = async (index: Record<string, unknown>) =>
        parseTextContent(
          await client.callTool({ name: 'sync_from_index', arguments: { index, projectId } })
        ) as SyncAnswer;

      const codeOnly = await sync(code);
      const withEvidence = await sync({ ...code, ...evidence });

      expect(withEvidence.criteria).toMatchObject({
        total: 4,
        indexed: 3,
        verified: 1,
        failing: 1,
        unverified: 1,
        malformed: []
      });
      expect(withEvidence.criteria.entries.find((e) => e.criterionId === added.refs!.mud)).toMatchObject({
        indexed: false,
        standing: 'active'
      });
      expect(withEvidence.criteria.entries.find((e) => e.criterionId === refs.silent)?.file).toBe(
        'silent.test.ts'
      );
      // Criterion entries are neither orphans nor implementation reports.
      expect(withEvidence.orphans.total).toBe(0);
      expect(withEvidence.synced).toBe(codeOnly.synced);
      expect(withEvidence.skipped).toBe(codeOnly.skipped);
      expect(withEvidence.ok).toBe(codeOnly.ok);
      expect(codeOnly.criteria).toMatchObject({ total: 4, indexed: 0, verified: 0, failing: 0, unverified: 0 });

      // A malformed block is reported and the sync still answers.
      const broken = await sync({
        ...code,
        [`criterion:${refs.silent}`]: { verification: { kind: 'vibes' } }
      });
      expect(broken.criteria.malformed.map((m) => m.key)).toEqual([`criterion:${refs.silent}`]);
      expect(broken.criteria.unverified).toBe(1);
      expect(broken.synced).toBe(codeOnly.synced);
      await server.close();
    });

    describe('evidence kept with the status', () => {
      type EvidenceRow = {
        criterionId: string;
        title: string;
        standing: string;
        key: string;
        indexed: boolean;
        state: string;
        stale: boolean;
        file?: string;
        line?: number;
        verification?: { kind: string; lastResult?: { passed: boolean } };
        specVersion?: string;
        syncedAt?: string;
      };
      type StatusAnswer = {
        status?: null;
        revision?: number;
        actions?: readonly { actionId: string; auditMeta?: { verifiedAt?: string; kind?: string } }[];
        criteria: readonly EvidenceRow[];
        orphanedCriteria: number;
        verified: { actions: number; total: number };
      };
      type SyncAnswer = {
        ok: boolean;
        criteria: { indexed: number };
        verified: { actions: number; cleared: number };
        criteriaNotKept?: unknown;
      };
      const at = '2026-09-20T10:00:00.000Z';
      // The fixed test clock stamps every element at 2026-05-09.
      const writtenBeforeTheCriterion = '2026-01-01T00:00:00.000Z';
      const writtenAfterTheCriterion = '2026-06-01T00:00:00.000Z';

      const tools = (client: Client, projectId: string, featureId: string) => ({
        sync: async (index: Record<string, unknown>) =>
          parseTextContent(
            await client.callTool({ name: 'sync_from_index', arguments: { index, projectId } })
          ) as SyncAnswer,
        read: async (scope: Record<string, string> = {}) =>
          parseTextContent(
            await client.callTool({
              name: 'get_implementation_status',
              arguments: { featureId, ...scope }
            })
          ) as StatusAnswer
      });

      it('lists every criterion before anything was reported, next to the null status', async () => {
        const { client, server } = await setup();
        const { projectId, featureId, refs } = await footsteps(client);
        const { read } = tools(client, projectId, featureId);

        const answer = await read();

        expect(answer.status).toBeNull();
        expect(answer.criteria).toEqual([
          {
            criterionId: refs.silent,
            title: 'Footsteps are silent in water',
            standing: 'active',
            key: `criterion:${refs.silent}`,
            indexed: false,
            state: 'none',
            stale: false
          }
        ]);
        expect(answer.orphanedCriteria).toBe(0);
        expect(answer.verified).toEqual({ actions: 0, total: 0 });
        // The scoped reads keep their answer as it was.
        expect(await read({ actionId: refs.step! })).toEqual({ status: null });
        await server.close();
      });

      it('keeps what verifies each criterion, and reads it back against the spec', async () => {
        const { client, server } = await setup();
        const { projectId, featureId, refs } = await footsteps(client);
        const { sync, read } = tools(client, projectId, featureId);
        const added = parseTextContent(
          await client.callTool({
            name: 'apply_batch',
            arguments: {
              featureId,
              operations: [
                { kind: 'add_acceptance_criterion', ref: 'shallow', title: 'Shallow water is audible' },
                { kind: 'add_acceptance_criterion', ref: 'wading', title: 'Wading is louder' },
                { kind: 'add_acceptance_criterion', ref: 'mud', title: 'Mud muffles every step' }
              ]
            }
          })
        ) as Ack;
        const code = {
          [`surface:${refs.shore}`]: { status: 'implemented', file: 'shore.ts', line: 1, signature: 'export const shore' },
          [`action:${refs.step}`]: { status: 'implemented', file: 'step.ts', line: 1, signature: 'export const step' }
        };

        const first = await sync({
          ...code,
          [`criterion:${refs.silent}`]: {
            file: 'silent.test.ts',
            line: 12,
            specVersion: writtenBeforeTheCriterion,
            verification: { kind: 'unit', lastResult: { passed: true, at } }
          },
          [`criterion:${added.refs!.shallow}`]: {
            file: 'shallow.test.ts',
            specVersion: writtenAfterTheCriterion,
            verification: { kind: 'e2e', lastResult: { passed: false, at } }
          },
          [`criterion:${added.refs!.wading}`]: { verification: { kind: 'manual' } }
        });
        expect(first.ok).toBe(true);
        expect(first.criteriaNotKept).toBeUndefined();
        expect(first.criteria.indexed).toBe(3);

        const kept = await read();
        const row = (id: string | undefined) => kept.criteria.find((r) => r.criterionId === id)!;
        expect(kept.criteria.map((r) => r.criterionId)).toEqual([
          refs.silent,
          added.refs!.shallow,
          added.refs!.wading,
          added.refs!.mud
        ]);
        expect(row(refs.silent)).toMatchObject({
          indexed: true,
          state: 'verified',
          stale: true,
          file: 'silent.test.ts',
          line: 12,
          specVersion: writtenBeforeTheCriterion,
          syncedAt: '2026-05-09T00:00:00.000Z'
        });
        expect(row(added.refs!.shallow)).toMatchObject({ state: 'failing', stale: false });
        expect(row(added.refs!.wading)).toMatchObject({ state: 'unverified', stale: false });
        expect(row(added.refs!.mud)).toMatchObject({ indexed: false, state: 'none', stale: false });
        expect(kept.orphanedCriteria).toBe(0);
        // The action and surface reports are where they were.
        expect(kept.actions).toHaveLength(1);

        // A partial index: only `shallow` is named, now passing. `silent` and
        // `wading` are not retracted by silence; `mud` still has nothing.
        await sync({
          ...code,
          [`criterion:${added.refs!.shallow}`]: {
            file: 'shallow.test.ts',
            verification: { kind: 'e2e', lastResult: { passed: true, at } }
          }
        });
        const afterPartial = await read();
        const states = Object.fromEntries(afterPartial.criteria.map((r) => [r.criterionId, r.state]));
        expect(states).toEqual({
          [refs.silent!]: 'verified',
          [added.refs!.shallow!]: 'verified',
          [added.refs!.wading!]: 'unverified',
          [added.refs!.mud!]: 'none'
        });

        // An entry that says `missing` removes the record.
        await sync({ ...code, [`criterion:${refs.silent}`]: { status: 'missing', file: 'silent.test.ts' } });
        expect((await read()).criteria.find((r) => r.criterionId === refs.silent)).toMatchObject({
          indexed: false,
          state: 'none'
        });

        // A record whose criterion is gone is left out of the answer, and counted.
        await client.callTool({
          name: 'remove_acceptance_criterion',
          arguments: { featureId, criterionId: added.refs!.wading }
        });
        const afterRemoval = await read();
        expect(afterRemoval.criteria.map((r) => r.criterionId)).not.toContain(added.refs!.wading);
        expect(afterRemoval.orphanedCriteria).toBe(1);
        await server.close();
      });

      it('an index that names no criterion leaves the status record as a 0.23 sync left it', async () => {
        const { client, server } = await setup();
        const { projectId, featureId, refs } = await footsteps(client);
        const { sync, read } = tools(client, projectId, featureId);

        const answer = await sync({
          [`surface:${refs.shore}`]: { status: 'implemented', file: 'shore.ts', line: 1, signature: 'export const shore' },
          [`action:${refs.step}`]: { status: 'implemented', file: 'step.ts', line: 1, signature: 'export const step' }
        });

        expect(answer.verified).toEqual({ actions: 0, cleared: 0 });
        const kept = await read();
        // One revision per report (the action, the surface), none for criteria.
        expect(kept.revision).toBe(2);
        expect(kept.criteria).toHaveLength(1);
        expect(kept.criteria[0]).toMatchObject({ indexed: false, state: 'none' });
        await server.close();
      });

      it('carries verifiedAt into the action report, and clears it when a later sync drops it', async () => {
        const { client, server } = await setup();
        const { projectId, featureId, refs } = await footsteps(client);
        const { sync, read } = tools(client, projectId, featureId);
        const surface = { status: 'implemented', file: 'shore.ts', line: 1, signature: 'export const shore' };
        const step = { status: 'implemented', file: 'step.ts', line: 1, signature: 'export const step' };
        const index = (action: Record<string, unknown>) => ({
          [`surface:${refs.shore}`]: surface,
          [`action:${refs.step}`]: action
        });

        const proven = await sync(index({ ...step, kind: 'domain-service', verifiedAt: at, verifiedScenarios: 3 }));
        expect(proven.verified).toEqual({ actions: 1, cleared: 0 });
        const whole = await read();
        expect(whole.verified).toEqual({ actions: 1, total: 1 });
        expect(whole.actions![0]!.auditMeta).toMatchObject({ verifiedAt: at, kind: 'domain-service' });
        const scoped = (await read({ actionId: refs.step! })) as unknown as {
          action: { auditMeta?: { verifiedAt?: string } };
          criteria?: unknown;
          verified?: unknown;
        };
        expect(scoped.action.auditMeta?.verifiedAt).toBe(at);
        // The scoped reads gain nothing else.
        expect(scoped.criteria).toBeUndefined();
        expect(scoped.verified).toBeUndefined();

        // The same entry, synced without the stamp: the proof goes, and the sync says so.
        const claimed = await sync(index({ ...step, kind: 'domain-service' }));
        expect(claimed.verified).toEqual({ actions: 0, cleared: 1 });
        const after = await read();
        expect(after.verified).toEqual({ actions: 0, total: 1 });
        expect(after.actions![0]!.auditMeta).toEqual({ kind: 'domain-service' });

        // Nothing left to clear the second time, and a non-string stamp is not proof.
        expect((await sync(index({ ...step, verifiedAt: true }))).verified).toEqual({
          actions: 0,
          cleared: 0
        });
        await server.close();
      });

      it('carries the last result of each scenario into the action report, and drops what it cannot read', async () => {
        const { client, server } = await setup();
        const { projectId, featureId, refs } = await footsteps(client);
        const { sync, read } = tools(client, projectId, featureId);
        const surface = { status: 'implemented', file: 'shore.ts', line: 1, signature: 'export const shore' };
        const step = { status: 'implemented', file: 'step.ts', line: 1, signature: 'export const step' };
        const index = (action: Record<string, unknown>) => ({
          [`surface:${refs.shore}`]: surface,
          [`action:${refs.step}`]: action
        });
        type Meta = { verifiedAt?: string; scenarioResults?: Record<string, unknown> };

        // One scenario failed: no verifiedAt, and the failure is kept apart from what never ran.
        await sync(
          index({
            ...step,
            scenarioResults: {
              s1: { passed: true, at, revision: 'abc1234' },
              s2: { passed: false, at, revision: 'abc1234', dirty: true },
              s3: { passed: 'yes', at },
              s4: { passed: true }
            }
          })
        );
        const whole = await read();
        expect((whole.actions![0]!.auditMeta as Meta).scenarioResults).toEqual({
          s1: { passed: true, at, revision: 'abc1234' },
          s2: { passed: false, at, revision: 'abc1234', dirty: true }
        });
        expect((whole.actions![0]!.auditMeta as Meta).verifiedAt).toBeUndefined();
        const scoped = (await read({ actionId: refs.step! })) as unknown as { action: { auditMeta?: Meta } };
        expect(scoped.action.auditMeta?.scenarioResults?.s2).toEqual({ passed: false, at, revision: 'abc1234', dirty: true });

        // Rebuilt from the entry on every report: synced without them, they go.
        await sync(index({ ...step, kind: 'domain-service' }));
        expect((await read()).actions![0]!.auditMeta).toEqual({ kind: 'domain-service' });
        await server.close();
      });

      it('never moves maturity, whatever the evidence says', async () => {
        const { client, server } = await setup();
        const { projectId, featureId, refs } = await footsteps(client);
        const { sync } = tools(client, projectId, featureId);
        const score = async () =>
          JSON.stringify(
            parseTextContent(await client.callTool({ name: 'score_feature', arguments: { featureId } }))
          );
        const before = await score();

        await sync({
          [`surface:${refs.shore}`]: { status: 'implemented', file: 'shore.ts', line: 1, signature: 'export const shore' },
          [`action:${refs.step}`]: { status: 'implemented', file: 'step.ts', line: 1, signature: 'step', verifiedAt: at },
          [`criterion:${refs.silent}`]: { verification: { kind: 'unit', lastResult: { passed: false, at } } }
        });

        expect(await score()).toBe(before);
        await server.close();
      });
    });

    it('get_drift reports a criterion entry stale after the criterion changed, never an orphan', async () => {
      const { client, server } = await setup();
      const { projectId, featureId, refs } = await footsteps(client);
      const key = `criterion:${refs.silent}`;
      // The fixed test clock stamps every write at 2026-05-09.
      const drift = async (specVersion: string) =>
        parseTextContent(
          await client.callTool({
            name: 'get_drift',
            arguments: { projectId, index: { [key]: { specVersion, verification: { kind: 'unit' } } } }
          })
        ) as { stale: readonly { key: string; scope: string }[]; orphans: readonly unknown[]; checked: number };

      const fresh = await drift('2026-06-01T00:00:00.000Z');
      expect(fresh).toMatchObject({ stale: [], orphans: [], checked: 1 });

      const old = await drift('2026-01-01T00:00:00.000Z');
      expect(old.orphans).toEqual([]);
      expect(old.stale).toEqual([expect.objectContaining({ key, scope: 'element' })]);
      expect(featureId).toBeTruthy();
      await server.close();
    });
  });

  it('stores a shared entity once and resolves it from every referencing feature', async () => {
    const { client, server, repo } = await setup();

    const project = parseTextContent(
      await client.callTool({
        name: 'create_project',
        arguments: {
          name: 'Commerce',
          description: 'Ordering and fulfilment.',
          features: [
            { name: 'Data Model', description: 'Canonical domain objects.' },
            { name: 'Checkout', description: 'Pay for a cart.' },
            { name: 'Fulfilment', description: 'Ship what was paid for.' }
          ]
        }
      })
    ) as { id: string; features: readonly { id: string }[] };
    const [dataModelId, checkoutId, fulfilmentId] = project.features.map((f) => f.id) as [
      string,
      string,
      string
    ];

    // The copy-per-feature pattern this feature exists to kill: the same Order
    // entity authored identically in three features.
    const addOrder = async (featureId: string) =>
      parseTextContent(
        await client.callTool({
          name: 'add_entity',
          arguments: {
            featureId,
            namespace: 'order',
            description: 'A customer order.',
            fields: [
              { name: 'total', type: 'number', description: 'Order total in cents.' }
            ]
          }
        })
      ) as { id: string };
    await addOrder(dataModelId);
    await addOrder(checkoutId);
    await addOrder(fulfilmentId);

    const promoted = parseTextContent(
      await client.callTool({
        name: 'promote_to_project_library',
        arguments: { featureId: dataModelId, kind: 'entity', id: (await addOrderId(repo, dataModelId)) }
      })
    ) as { ok: boolean; id: string; rewrittenFeatures: readonly string[] };
    expect(promoted.ok).toBe(true);
    // All three features were collapsed onto the one canonical definition.
    expect([...promoted.rewrittenFeatures].sort()).toEqual(
      [dataModelId, checkoutId, fulfilmentId].sort()
    );

    // Stored ONCE: the project holds the definition, the features hold refs.
    const stored = await repo.get(checkoutId as never);
    expect(stored?.entities).toHaveLength(0);
    expect(stored?.entityRefs).toEqual([promoted.id]);

    // …and every consumer still sees it as if it were local. get_feature runs
    // through the same project-scoped repository verify and model_check do.
    const index = parseTextContent(
      await client.callTool({ name: 'get_feature', arguments: { featureId: fulfilmentId } })
    ) as { entities: readonly { id: string }[] };
    expect(index.entities.map((e) => e.id)).toEqual([promoted.id]);

    const verdict = parseTextContent(
      await client.callTool({ name: 'verify', arguments: { featureId: checkoutId } })
    ) as { passed: boolean; features: readonly { checks: readonly { status: string }[] }[] };
    expect(verdict.features[0]?.checks.every((c) => c.status !== 'fail')).toBe(true);

    await server.close();
  });

  it('reports a dangling library ref per feature instead of losing the feature', async () => {
    const { client, server, repo } = await setup();
    const project = parseTextContent(
      await client.callTool({
        name: 'create_project',
        arguments: {
          name: 'Billing',
          description: 'Invoices.',
          features: [{ name: 'Invoices', description: 'Issue invoices.' }]
        }
      })
    ) as { id: string; features: readonly { id: string }[] };
    const featureId = project.features[0]!.id;

    await client.callTool({
      name: 'add_entity',
      arguments: {
        featureId,
        namespace: 'invoice',
        description: 'A bill.',
        fields: []
      }
    });
    const entityId = await addOrderId(repo, featureId);
    const promoted = parseTextContent(
      await client.callTool({
        name: 'promote_to_project_library',
        arguments: { featureId, kind: 'entity', id: entityId }
      })
    ) as { id: string };

    await client.callTool({
      name: 'remove_project_definition',
      arguments: { projectId: project.id, kind: 'entity', id: promoted.id }
    });

    // The feature still LOADS (never a whole-query failure) and names the fix.
    const stillThere = parseTextContent(
      await client.callTool({ name: 'list_features', arguments: {} })
    ) as readonly unknown[];
    expect(stillThere.length).toBeGreaterThan(0);

    const verdict = parseTextContent(
      await client.callTool({ name: 'get_spec_gaps', arguments: { featureId } })
    ) as unknown;
    expect(verdict).toBeDefined();

    const library = parseTextContent(
      await client.callTool({ name: 'list_project_library', arguments: { projectId: project.id } })
    ) as { dangling: readonly { kind: string; id: string; featureId: string }[] };
    expect(library.dangling).toEqual([
      { kind: 'entity', id: promoted.id, featureId }
    ]);

    await server.close();
  });

  describe('sync_from_index: a surface resolves its children unless it is missing', () => {
    type SurfaceAck = { ok: boolean; scope: string; found: number; missing: number };
    type SyncAnswer = { ok: boolean; orphans: { total: number }; acks: readonly SurfaceAck[] };

    // One surface with two states and one invariant, every one of them indexed.
    // Only the status of the `surface:<id>` entry changes between runs.
    const island = async (client: Client) => {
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
      const featureId = project.features[0]!.id;
      const built = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            operations: [
              { kind: 'add_surface', ref: 'shore', name: 'Shore', type: 'custom', description: 'Where the tide reaches.' },
              { kind: 'add_state_definition', surfaceRef: 'shore', path: 'tide.level', type: 'number', defaultValue: 0, description: 'How high the water is.' },
              { kind: 'add_state_definition', surfaceRef: 'shore', path: 'tide.rising', type: 'boolean', defaultValue: false, description: 'Whether it comes in.' },
              {
                kind: 'add_surface_invariant',
                ref: 'floor',
                surfaceRef: 'shore',
                name: 'Level never negative',
                description: 'The water level is never below zero.',
                condition: { left: 'tide.level', operator: 'greater_or_equal', right: 0 },
                message: 'The tide cannot go below zero.'
              }
            ]
          }
        })
      ) as { ok: boolean; refs: Record<string, string> };
      expect(built, JSON.stringify(built)).toMatchObject({ ok: true });
      return { projectId: project.id, refs: built.refs };
    };

    const run = async (client: Client, projectId: string, refs: Record<string, string>, status: string) => {
      const at = (file: string) => ({ status: 'implemented', file, line: 1, signature: `export const ${file}` });
      const answer = parseTextContent(
        await client.callTool({
          name: 'sync_from_index',
          arguments: {
            projectId,
            index: {
              [`surface:${refs.shore}`]: { status, file: 'shore.ts', line: 1, signature: 'export const shore' },
              'state:tide.level': at('level'),
              'state:tide.rising': at('rising'),
              [`surface_invariant:${refs.floor}`]: at('floor')
            }
          }
        })
      ) as SyncAnswer;
      return { answer, surface: answer.acks.find((a) => a.scope === 'surface')! };
    };

    it('a partial surface still reports its indexed states and invariants as found', async () => {
      const { client, server } = await setup();
      const { projectId, refs } = await island(client);

      const implemented = await run(client, projectId, refs, 'implemented');
      const partial = await run(client, projectId, refs, 'partial');

      expect(implemented.surface).toMatchObject({ ok: true, found: 3, missing: 0 });
      // The field report: every state of a partial surface came back missing
      // while the sync said ok with zero orphans.
      expect(partial.surface).toMatchObject({ ok: true, found: 3, missing: 0 });
      expect(partial.answer.orphans.total).toBe(0);
      await server.close();
    });

    it('a missing surface resolves none of its children', async () => {
      const { client, server } = await setup();
      const { projectId, refs } = await island(client);

      const missing = await run(client, projectId, refs, 'missing');

      expect(missing.surface).toMatchObject({ ok: true, found: 0, missing: 3 });
      await server.close();
    });

    it('names the children a sent surface came without, and stays ok (criterion 1f758e2d)', async () => {
      const { client, server } = await setup();
      const { projectId, refs } = await island(client);

      const answer = parseTextContent(
        await client.callTool({
          name: 'sync_from_index',
          arguments: {
            projectId,
            index: {
              [`surface:${refs.shore}`]: { status: 'implemented', file: 'shore.ts', line: 1, signature: 'export const shore' },
              'state:tide.level': { status: 'implemented', file: 'level', line: 1, signature: 'export const level' }
            }
          }
        })
      ) as SyncAnswer & { incomplete: { total: number; entries: { key: string; missing: string[] }[] } };

      expect(answer.ok).toBe(true);
      expect(answer.incomplete.total).toBe(1);
      expect(answer.incomplete.entries[0]).toMatchObject({
        key: `surface:${refs.shore}`,
        missing: ['state:tide.rising', `surface_invariant:${refs.floor}`]
      });
      const complete = await run(client, projectId, refs, 'implemented');
      expect((complete.answer as unknown as { incomplete: { total: number } }).incomplete.total).toBe(0);
      await server.close();
    });
  });
});
