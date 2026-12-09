import { afterEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { fixedClock } from '../../src/shared/domain/Clock';
import { InMemoryFeatureRepository } from '../../src/features/behavior-model/infrastructure/persistence/InMemoryFeatureRepository';
import { storefrontFeature } from '../../src/features/behavior-model/infrastructure/seed/seedStorefront';
import { asAcceptanceCriterionId } from '../../src/features/behavior-model/domain/value-objects/ids';
import { exportFeatureToJson, importFeatureFromJson } from '../../src/features/behavior-model/infrastructure/io/FeatureJson';
import { buildServer } from '../server';
import { detectSpecGaps } from './specGaps';

const opened: { close(): Promise<void> }[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map((s) => s.close())); });
const unpack = (result: unknown) => JSON.parse((result as { content: { text: string }[] }).content[0].text);
async function setup() {
  const repo = new InMemoryFeatureRepository();
  const feature = structuredClone({ ...storefrontFeature, acceptanceCriteria: [
    { id: asAcceptanceCriterionId('active'), title: 'The cart can be opened', given: '', when: '', then: '', expectedOutcome: 'success' as const },
    { id: asAcceptanceCriterionId('draft'), title: 'A later requirement', given: '', when: '', then: '', expectedOutcome: 'success' as const, status: 'draft' as const },
    { id: asAcceptanceCriterionId('old'), title: 'A retired requirement', given: '', when: '', then: '', expectedOutcome: 'success' as const, status: 'superseded' as const }
  ] });
  await repo.save(feature);
  let next = 0;
  const server = buildServer(repo, { ids: () => `criterion-link-${++next}`, clock: fixedClock('2026-12-09T12:00:00Z') });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'criterion-coverage-test', version: '1' });
  await Promise.all([server.connect(b), client.connect(a)]);
  opened.push(client, server);
  const surface = feature.surfaces[0];
  const action = surface.actions[0];
  const args = { featureId: String(feature.id), surfaceId: String(surface.id), actionId: String(action.id), name: 'Exercise the criterion', description: 'An executable example linked to its requirement.', expectedStatus: 'success' };
  const read = async () => (await repo.get(feature.id))!;
  return { client, repo, feature, surface, action, args, read };
}
const uncovered = (feature: typeof storefrontFeature) => detectSpecGaps(feature, new Set()).filter((g) => g.code === 'criterion-without-scenario');

describe('scenario links to acceptance criteria (EVO-202)', () => {
  it('reports only an active uncovered criterion as a recommendation', async () => {
    const { feature } = await setup();
    expect(uncovered(feature)).toMatchObject([{ entityId: 'active', severity: 'recommended', entityType: 'criterion' }]);
  });

  it('preserves links through the individual tool, JSON persistence and a batch update that clears them', async () => {
    const { client, args, read } = await setup();
    await client.callTool({ name: 'add_scenario', arguments: { ...args, acceptanceCriterionIds: ['active'] } });
    const linked = await read();
    const scenario = linked.surfaces[0].actions[0].scenarios!.at(-1)!;
    expect(scenario.acceptanceCriterionIds).toEqual(['active']);
    expect(uncovered(importFeatureFromJson(exportFeatureToJson(linked)))).toEqual([]);
    const answer = unpack(await client.callTool({ name: 'apply_batch', arguments: { featureId: args.featureId, operations: [{ kind: 'update_scenario', surfaceId: args.surfaceId, actionId: args.actionId, scenarioId: scenario.id, acceptanceCriterionIds: [] }] } }));
    expect(answer.ok).toBe(true);
    expect(uncovered(await read())).toHaveLength(1);
  });

  it('rejects unknown and duplicate links atomically rather than saving a stripped scenario', async () => {
    const { client, args, read } = await setup();
    const before = await read();
    for (const links of [['missing'], ['active', 'active']]) {
      const answer = unpack(await client.callTool({ name: 'apply_batch', arguments: { featureId: args.featureId, operations: [{ ...args, kind: 'add_scenario', acceptanceCriterionIds: links }] } }));
      expect(answer.ok).toBe(false);
      expect(await read()).toEqual(before);
    }
  });

  it('does not count a disabled scenario, action or surface as coverage', async () => {
    const { client, args, read } = await setup();
    await client.callTool({ name: 'add_scenario', arguments: { ...args, acceptanceCriterionIds: ['active'] } });
    for (const level of ['scenario', 'action', 'surface']) {
      const candidate = structuredClone(await read());
      const surface = candidate.surfaces[0] as unknown as Record<string, unknown>;
      const action = candidate.surfaces[0].actions[0] as unknown as Record<string, unknown>;
      const scenario = candidate.surfaces[0].actions[0].scenarios!.at(-1)! as unknown as Record<string, unknown>;
      (level === 'surface' ? surface : level === 'action' ? action : scenario).disabled = { reason: 'Put aside', at: 'now' };
      expect(uncovered(candidate)).toHaveLength(1);
    }
  });
});
