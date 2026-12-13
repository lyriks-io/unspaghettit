import { z } from 'zod';
import type { ContextChange, ProverHost } from '../../src/features/prover/ProverPort';
import type { Feature } from '../../src/features/behavior-model/domain/entities/Feature';
import { analyzeActionDecisions } from '../../src/features/behavior-model/domain/services/DecisionAnalysis';
import { runScenariosUseCase } from '../../src/features/simulator/application/use-cases/RunScenarios';
import { composeProjectChange } from '../../src/features/prover/application/composeProjectChange';
import { proverHost } from './prover';
import { modelGaps } from './modelGaps';
import { text, type ToolDeps } from './_shared';

export interface BehaviorChangeInput {
  featureId: string;
  operations: readonly Record<string, unknown>[];
  mintedIds?: readonly string[];
  blank?: boolean;
  remove?: boolean;
  projectId?: string;
  contextChanges?: readonly ContextChange[];
  projectOperations?: readonly Record<string, unknown>[];
  language?: 'en' | 'fr';
}

/** Deterministic checks every edition can run, on exactly the snapshots used by the prover. */
export async function compareBehavior(host: ProverHost, input: BehaviorChangeInput) {
  const featureId = input.blank ? input.featureId : await host.features.resolveId(input.featureId);
  const before = input.blank ? host.features.blank(featureId, 'New feature') : await host.features.get(featureId);
  if (!before) throw new Error(`Feature ${featureId} not found.`);
  if (input.remove && input.operations.length) throw new Error('A removed feature cannot also have operations.');
  if (!input.remove && !input.operations.length) throw new Error('Send operations or remove:true.');
  const tried = input.remove ? { ok: true as const, after: host.features.blank(featureId, 'Removed feature') } : host.features.tryChange(before, input.operations, input.mintedIds);
  if (tried.ok === false) return { ok: false, persisted: false, errors: tried.errors };
  const owner = input.projectId ? await host.projects.get(input.projectId) : await host.projects.owning(featureId);
  if (input.projectId && !owner) throw new Error(`Project ${input.projectId} could not be loaded.`);
  const snapshot = await composeProjectChange(host, { ...input, featureId, before, after: tried.after, owner });
  // One snapshot per side, compared in one go: each model is told from the others once.
  const run = runScenariosUseCase({ stableModels: true });
  const decisions = (f: Feature) => f.surfaces.flatMap((s) => s.actions.flatMap((a) => analyzeActionDecisions(a).map((finding) => ({
    kind: finding.kind, severity: finding.severity,
    on: `${a.id}:${finding.rulePositions.map((p) => a.rules[p - 1]?.id ?? p).join(',')}`,
    detail: `${a.name}: ${finding.detail}`
  }))));
  const compare = (id: string) => {
    const was = snapshot.before.get(id) ?? host.features.blank(id, 'New feature');
    const now = snapshot.after.get(id) ?? host.features.blank(id, 'Removed feature');
    const scenarios = (feature: Feature, side: 'before' | 'after') => run({ feature,
      projectFeatures: [...snapshot[side].values()].filter((f) => f.id !== feature.id),
      projectInvariants: side === 'before' ? snapshot.rulesBefore : snapshot.rulesAfter, language: input.language ?? 'en'
    }).results;
    const old = new Map(scenarios(was, 'before').map((r) => [`${r.actionId}:${r.scenarioId}`, r]));
    const next = new Map(scenarios(now, 'after').map((r) => [`${r.actionId}:${r.scenarioId}`, r]));
    const changes = [...new Set([...old.keys(), ...next.keys()])].sort().flatMap((key) => {
      const a = old.get(key), b = next.get(key);
      if (a && b && a.pass === b.pass) return [];
      const row = b ?? a!;
      return [{ actionId: String(row.actionId), scenarioId: String(row.scenarioId), actionName: row.actionName,
        scenarioName: row.scenarioName, ...(a ? { before: a.pass ? 'pass' : 'fail' } : {}),
        ...(b ? { after: b.pass ? 'pass' : 'fail' } : {}), reason: (b ?? a!).summary }];
    });
    const prior = [...decisions(was), ...modelGaps(was, input.language)], current = [...decisions(now), ...modelGaps(now, input.language)];
    const key = (f: typeof prior[number]) => `${f.kind}:${f.on}`;
    const findingsAppeared = current.filter((f) => !prior.some((p) => key(p) === key(f)));
    const findingsResolved = prior.filter((f) => !current.some((p) => key(p) === key(f)));
    return { featureId: id, featureName: now.name || was.name,
      proven: { before: false, after: false, reason: 'Scenario and structural rule checks ran; formal path proofs were not requested.' },
      statements: [], actions: [], goals: [], scenarios: changes, findingsAppeared, findingsResolved,
      unchanged: false, checksCompleted: ['scenarios', 'structural-rules', 'model-gaps'] };
  };
  const ids = [...new Set([...snapshot.before.keys(), ...snapshot.after.keys()])].sort();
  return { ok: true, persisted: false, ...compare(featureId),
    contextApplied: { features: (input.contextChanges ?? []).map((c) => c.featureId), projectRules: Boolean(input.projectOperations?.length), removal: input.remove === true },
    scope: ids.map((id) => ({ featureId: id, featureName: (snapshot.after.get(id) ?? snapshot.before.get(id))!.name, reason: 'changed' })),
    dependents: ids.filter((id) => id !== featureId).map(compare).filter((c) => c.scenarios.length || c.findingsAppeared.length || c.findingsResolved.length)
  };
}

export const registerCompareBehaviorTool = (deps: ToolDeps): void => {
  deps.server.registerTool('compare_behavior', {
    description: 'Compare every authored scenario and structural rule finding before and after the complete request, without saving anything or requiring a solver. Compose contextChanges and projectOperations on one target project snapshot. Retired scenarios are distinguished from retained failures. Formal path proofs are explicitly not claimed. A failed context returns an error, never a partial success.',
    inputSchema: {
      featureId: z.string(), operations: z.array(z.record(z.string(), z.unknown())),
      mintedIds: z.array(z.string()).optional(), blank: z.boolean().optional(), remove: z.boolean().optional(), projectId: z.string().optional(),
      contextChanges: z.array(z.object({ featureId: z.string(), operations: z.array(z.record(z.string(), z.unknown())).optional(), mintedIds: z.array(z.string()).optional(), blank: z.boolean().optional(), remove: z.boolean().optional() })).optional(),
      projectOperations: z.array(z.record(z.string(), z.unknown())).optional(), language: z.enum(['en', 'fr']).optional()
    }
  }, async (input) => { try { return text(await compareBehavior(proverHost(deps), input)); } catch (e) { return text({ ok: false, persisted: false, errors: [(e as Error).message] }); } });
};
