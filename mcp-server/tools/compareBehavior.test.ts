import { afterEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { InMemoryFeatureRepository } from '../../src/features/behavior-model/infrastructure/persistence/InMemoryFeatureRepository';
import { InMemoryProjectRepository } from '../../src/features/projects/infrastructure/persistence/InMemoryProjectRepository';
import type { Feature } from '../../src/features/behavior-model/domain/entities/Feature';
import { blankFeature } from './simulateSteps';
import { buildServer } from '../server';
import { runScenariosUseCase } from '../../src/features/simulator/application/use-cases/RunScenarios';

const opened: { close(): Promise<void> }[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map((s) => s.close())); });
const feature = (id: string): Feature => ({ ...blankFeature(id, id), surfaces: [{
  id: `s-${id}`, name: 'Reading', type: 'screen', stateDefinitions: [], rules: [], invariants: [], transitions: [],
  actions: [{ id: `a-${id}`, name: 'Read', intent: 'Read without changing anything.', parameters: [], requiredStates: [],
    rules: [{ id: `r-${id}`, category: 'business', effect: { id: `e-${id}`, type: 'allow_action' } }],
    effects: [], invariants: [], transitions: [], emittedEvents: [],
    scenarios: [{ id: `example-${id}`, name: 'A reader can read', description: 'Reading is an intentional pure read.', expectedStatus: 'success', stateOverrides: [], parameterOverrides: [] }]
  }]
}] } as unknown as Feature);

async function setup(subject = feature('feature-a')) {
  const repo = new InMemoryFeatureRepository(), projectRepo = new InMemoryProjectRepository();
  const a = subject, b = feature('feature-b');
  await repo.save(a); await repo.save(b);
  await projectRepo.save({ id: 'project', name: 'Project', featureIds: [a.id, b.id], createdAt: '2026-12-09', updatedAt: '2026-12-09' } as never);
  let next = 0;
  const server = buildServer(repo, { projectRepo, ids: () => `comparison-${++next}` });
  const [x, y] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'comparison-test', version: '1' });
  await Promise.all([server.connect(y), client.connect(x)]); opened.push(client, server);
  const ask = async (args: Record<string, unknown>) => {
    const r = await client.callTool({ name: 'compare_behavior', arguments: { featureId: a.id, projectId: 'project', operations: [{ kind: 'update_action', surfaceId: 's-feature-a', actionId: 'a-feature-a', intent: 'Still read.' }], ...args } });
    return JSON.parse((r.content as { text: string }[])[0].text);
  };
  return { repo, a, b, ask };
}

describe('request verification without a solver (EVO-200)', () => {
  it('[criterion:ac-leaf-a5698346-5594-4e1b-acf1-cf9680df27f4] runs retained scenarios in Community and keeps an intentional pure read valid', async () => {
    const { ask, repo, a } = await setup();
    const result = await ask({});
    expect(result).toMatchObject({ ok: true, persisted: false, checksCompleted: ['scenarios', 'structural-rules', 'model-gaps'], proven: { before: false, after: false }, scenarios: [], findingsAppeared: [] });
    expect(await repo.get(a.id)).toEqual(a);
  });

  it('publishes the retained failing scenario and the structural conflict, without saving', async () => {
    const { ask, repo, a } = await setup();
    const result = await ask({ operations: [{ kind: 'add_action_rule', surfaceId: 's-feature-a', actionId: 'a-feature-a', rule: { category: 'business', description: 'Access is required.', effect: { type: 'block_action', reason: 'No access', description: 'Refuse access.' } } }] });
    expect(result.scenarios).toContainEqual(expect.objectContaining({ scenarioId: 'example-feature-a', before: 'pass', after: 'fail', reason: expect.any(String) }));
    expect(result.findingsAppeared.some((f: { kind: string }) => f.kind === 'conflicting-rules')).toBe(true);
    expect(await repo.get(a.id)).toEqual(a);
  });

  it('composes co-changes and removals and rejects invalid context atomically', async () => {
    const { ask, repo, b } = await setup();
    const contextChanges = [{ featureId: b.id, remove: true }];
    const result = await ask({ contextChanges });
    expect(result.contextApplied).toEqual({ features: [b.id], projectRules: false, removal: false });
    expect(result.dependents[0].scenarios[0]).toMatchObject({ before: 'pass' });
    expect(result.dependents[0].scenarios[0].after).toBeUndefined();
    const refused = await ask({ contextChanges: [{ featureId: b.id, operations: [{ kind: 'unknown_operation' }] }] });
    expect(refused.error ?? refused.message ?? refused).toBeTruthy();
    expect(refused.ok).not.toBe(true);
    expect(await repo.get(b.id)).toEqual(b);
  });

  it('compares modeling gaps on the target, including an active criterion without a scenario', async () => {
    const { ask } = await setup();
    const result = await ask({ operations: [{ kind: 'add_acceptance_criterion', title: 'A new requirement' }] });
    expect(result.findingsAppeared).toContainEqual(expect.objectContaining({ kind: 'gap:criterion-without-scenario', severity: 'recommended' }));
  });

  it('catches TASKYIO: removing access then allowing a comment breaks a retained multistep refusal scenario', async () => {
    const base = feature('feature-a');
    const subject = { ...base, surfaces: [{ ...base.surfaces[0], stateDefinitions: [
      { id: 'access-state', path: 'access.granted', type: 'boolean', defaultValue: true },
      { id: 'comment-state', path: 'comment.posted', type: 'boolean', defaultValue: false }
    ], actions: [
      { ...base.surfaces[0].actions[0], name: 'Post a comment',
        rules: [{ id: 'r-feature-a', category: 'permissions', condition: { left: 'access.granted', operator: 'is_false' }, effect: { id: 'e-deny', type: 'block_action', reason: 'No access, no comment' } }],
        effects: [{ id: 'post', type: 'set_state', path: 'comment.posted', value: true }],
        scenarios: [{ id: 'no-access-no-comment', name: 'Removed member cannot comment', description: 'Access is removed before the comment.', stateOverrides: [], parameterOverrides: [], expectedStatus: 'blocked', steps: [{ surfaceId: 's-feature-a', actionId: 'remove-access', parameterOverrides: [], expectedAssertions: [], expectedStatus: 'success' }] }]
      },
      { ...base.surfaces[0].actions[0], id: 'remove-access', name: 'Remove from the list', rules: [{ id: 'allow-remove', category: 'business', effect: { id: 'allow-remove-effect', type: 'allow_action' } }], effects: [{ id: 'remove', type: 'set_state', path: 'access.granted', value: false }], scenarios: [] }
    ] }] } as unknown as Feature;
    const { ask, repo } = await setup(subject);
    expect(runScenariosUseCase()({ feature: subject }).results).toEqual(expect.arrayContaining([expect.objectContaining({ scenarioId: 'no-access-no-comment', pass: true })]));
    const result = await ask({ operations: [
      { kind: 'remove_action_rule', surfaceId: 's-feature-a', actionId: 'a-feature-a', ruleId: 'r-feature-a' },
      { kind: 'add_action_rule', surfaceId: 's-feature-a', actionId: 'a-feature-a', rule: { category: 'business', description: 'The request permits a last comment.', effect: { type: 'allow_action', description: 'Permit the comment.' } } }
    ] });
    expect(result.scenarios).toContainEqual(expect.objectContaining({ scenarioId: 'no-access-no-comment', before: 'pass', after: 'fail', reason: expect.stringContaining('blocked') }));
    expect(await repo.get(subject.id)).toEqual(subject);
  });
});
