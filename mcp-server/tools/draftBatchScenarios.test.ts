import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { fixedClock } from '../../src/shared/domain/Clock';
import type { Feature } from '../../src/features/behavior-model/domain/entities/Feature';
import { InMemoryFeatureRepository } from '../../src/features/behavior-model/infrastructure/persistence/InMemoryFeatureRepository';
import { InMemoryProjectRepository } from '../../src/features/projects/infrastructure/persistence/InMemoryProjectRepository';
import type { ProjectId } from '../../src/features/projects/domain/value-objects/ids';
import {
  asActionId,
  asEffectId,
  asFeatureId,
  asInvariantId,
  asScenarioId,
  asStateDefinitionId,
  asSurfaceId
} from '../../src/features/behavior-model/domain/value-objects/ids';
import { asStatePath } from '../../src/features/behavior-model/domain/value-objects/StatePath';
import {
  ADRIEN,
  VALIDATION,
  validationFeature
} from '../../src/features/behavior-model/domain/services/DisabledElements.fixture';
import { runScenariosUseCase } from '../../src/features/simulator/application/use-cases/RunScenarios';
import { buildServer } from '../server';

/**
 * The scenario check a batch on a draft answers (simulate_steps with
 * newOperationsFrom) reads the draft as a full scenario run reads it: the
 * project's other features and rules, the model without its disabled
 * elements. A failure names the assertions that did not hold.
 */

const NOW = '2026-12-13T10:00:00.000Z';
const PROJECT_ID = 'proj-counter' as ProjectId;
const COUNTER = 'feat-counter';
const LIMITS = 'feat-limits';

const text = (r: unknown): string => {
  const content = (r as { content?: readonly { type: string; text: string }[] }).content;
  return content?.[0]?.text ?? '';
};

type Scenarios = {
  run: number;
  passed: number;
  failed: { scenarioId: string; reason: string }[];
  disabled?: { total: number };
};
type Walk = { ok: boolean; batch?: { scenarios?: Scenarios }; scenarios?: Scenarios; errors?: string[] };

/** The limit lives in another feature: the counter reads it only through the project's rule. */
const limitsFeature = (): Feature => ({
  id: asFeatureId(LIMITS),
  name: 'Set the limits',
  description: 'The limits the other features keep.',
  surfaces: [
    {
      id: asSurfaceId('srf-limits'),
      name: 'Limits',
      type: 'screen',
      description: 'The limits.',
      stateDefinitions: [
        {
          id: asStateDefinitionId('sd-max'),
          path: asStatePath('limits.max'),
          type: 'number',
          defaultValue: 1,
          description: 'The highest count allowed.'
        }
      ],
      actions: [],
      rules: [],
      invariants: [],
      transitions: []
    }
  ],
  personas: [],
  resources: [],
  entities: [],
  events: [],
  createdAt: NOW,
  updatedAt: NOW
});

/** A counter whose second increment breaks the project's rule, so its scenario expects a refusal. */
const counterFeature = (): Feature => ({
  id: asFeatureId(COUNTER),
  name: 'Count',
  description: 'A counter kept under the project limit.',
  surfaces: [
    {
      id: asSurfaceId('srf-counter'),
      name: 'Counter',
      type: 'screen',
      description: 'The counter.',
      stateDefinitions: [
        {
          id: asStateDefinitionId('sd-count'),
          path: asStatePath('counter.count'),
          type: 'number',
          defaultValue: 0,
          description: 'How many so far.'
        }
      ],
      actions: [
        {
          id: asActionId('act-increment'),
          name: 'Increment',
          intent: 'Count one more.',
          parameters: [],
          requiredStates: [],
          rules: [],
          invariants: [],
          effects: [
            {
              id: asEffectId('eff-increment'),
              type: 'set_state',
              path: asStatePath('counter.count'),
              value: {
                kind: 'add',
                left: { kind: 'state', path: asStatePath('counter.count') },
                right: { kind: 'literal', value: 1 }
              },
              description: 'One more.'
            }
          ],
          emittedEvents: [],
          transitions: [],
          scenarios: [
            {
              id: asScenarioId('scn-over-limit'),
              name: 'An increment over the limit is refused',
              description: 'The count is already at the limit.',
              stateOverrides: [{ path: asStatePath('counter.count'), value: 1 }],
              parameterOverrides: [],
              expectedStatus: 'blocked'
            }
          ]
        }
      ],
      rules: [],
      invariants: [],
      transitions: []
    }
  ],
  personas: [],
  resources: [],
  entities: [],
  events: [],
  createdAt: NOW,
  updatedAt: NOW
});

const setup = async () => {
  const repo = new InMemoryFeatureRepository();
  await repo.save(counterFeature());
  await repo.save(limitsFeature());
  await repo.save(validationFeature());
  const projectRepo = new InMemoryProjectRepository();
  await projectRepo.save({
    id: PROJECT_ID,
    name: 'Counter',
    description: 'A counter under a limit.',
    featureIds: [asFeatureId(COUNTER), asFeatureId(LIMITS)],
    projectInvariants: [
      {
        id: asInvariantId('pinv-under-limit'),
        name: 'The count stays under the limit',
        condition: {
          left: asStatePath('counter.count'),
          operator: 'lower_or_equal',
          right: { kind: 'state', path: asStatePath('limits.max') }
        },
        message: 'The count went over the limit.'
      }
    ],
    createdAt: NOW,
    updatedAt: NOW
  });
  await projectRepo.save({
    id: 'proj-validation' as ProjectId,
    name: 'Validation',
    description: 'Owns the validation feature.',
    featureIds: [asFeatureId(VALIDATION.feature)],
    createdAt: NOW,
    updatedAt: NOW
  });
  let n = 0;
  const server = buildServer(repo, { ids: () => `id-${n++}`, clock: fixedClock(NOW), projectRepo });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  const walk = async (args: Record<string, unknown>): Promise<Walk> =>
    JSON.parse(text(await client.callTool({ name: 'simulate_steps', arguments: args }))) as Walk;
  return { server, walk };
};

/** A batch that only declares one new state, as on the draft the lab probe met. */
const oneNewState = (surfaceId: string) => ({
  kind: 'add_state_definition',
  surfaceId,
  path: 'draft.flag',
  type: 'boolean',
  defaultValue: false,
  description: 'A new flag.'
});

describe('the scenario check of a batch on a draft', () => {
  it('runs with the project features and rules and gives the full run verdict [criterion:ac-leaf-b768e670-b522-4032-9ee9-bc324b6bbbcd]', async () => {
    const { server, walk } = await setup();
    const answer = await walk({
      featureId: COUNTER,
      operations: [oneNewState('srf-counter')],
      newOperationsFrom: 0,
      runScenarios: true
    });
    expect(answer.ok).toBe(true);
    // The full run: the project's rule reads the other feature's limit and refuses.
    expect(answer.scenarios).toMatchObject({ run: 1, passed: 1, failed: [] });
    // The batch check now agrees with it, where it used to report the scenario failing.
    expect(answer.batch?.scenarios).toMatchObject({ scope: 'feature', run: 1, passed: 1, failed: [] });
    await server.close();
  });

  it('answers the same verdict when the batch alone is asked, nothing else running', async () => {
    const { server, walk } = await setup();
    const answer = await walk({ featureId: COUNTER, operations: [oneNewState('srf-counter')], newOperationsFrom: 0 });
    expect(answer.batch?.scenarios).toMatchObject({ run: 1, passed: 1, failed: [] });
    await server.close();
  });

  it('leaves the disabled elements and their scenarios out, as the full run does [criterion:ac-leaf-9f33146d-8b89-4609-8177-6bfe0ed30d03]', async () => {
    const { server, walk } = await setup();
    const disableReopen = {
      kind: 'disable_element',
      elementId: VALIDATION.reopen,
      reason: ADRIEN.reason,
      by: ADRIEN.by
    };
    const answer = await walk({
      featureId: VALIDATION.feature,
      operations: [disableReopen, oneNewState(VALIDATION.surface)],
      newOperationsFrom: 1,
      runScenarios: true
    });
    expect(answer.ok).toBe(true);
    expect(answer.scenarios).toMatchObject({ run: 2, passed: 2, disabled: { total: 1 } });
    // The reopen scenario of the disabled action does not run in the batch check either.
    expect(answer.batch?.scenarios).toMatchObject({ scope: 'feature', run: 2, passed: 2, failed: [] });
    await server.close();
  });
});

describe('a failed scenario names the assertions that did not hold', () => {
  it('names each one by its path, the value expected and the value read, after the count [criterion:ac-leaf-801d4e4d-0a73-4d64-9c89-980e0bcf0063]', () => {
    const feature = validationFeature();
    const action = feature.surfaces[0]!.actions[0]!;
    const broken: Feature = {
      ...feature,
      surfaces: [
        {
          ...feature.surfaces[0]!,
          actions: [
            {
              ...action,
              scenarios: [
                {
                  id: asScenarioId('scn-wrong'),
                  name: 'Expects the wrong values',
                  description: 'Two of three assertions are wrong.',
                  stateOverrides: [],
                  parameterOverrides: [],
                  expectedStatus: 'success',
                  expectedAssertions: [
                    { path: asStatePath('element.validated'), operator: 'is_true' },
                    { path: asStatePath('element.validated'), operator: 'equals', value: false },
                    { path: asStatePath('session.role'), operator: 'equals', value: 'viewer' }
                  ]
                }
              ]
            }
          ]
        }
      ]
    };
    const output = runScenariosUseCase()({ feature: broken });
    const result = output.results.find((r) => String(r.scenarioId) === 'scn-wrong')!;
    expect(result.pass).toBe(false);
    expect(result.summary).toBe(
      'fail. 2/3 assertions did not hold: element.validated equals false, read true; session.role equals "viewer", read "editor"'
    );
    const failed = result.assertions.filter((a) => !a.held);
    expect(failed.map((a) => [a.path, a.expected, a.actual])).toEqual([
      ['element.validated', false, true],
      ['session.role', 'viewer', 'editor']
    ]);
    // An assertion that held carries no values: the row stays as it was.
    expect(result.assertions[0]).not.toHaveProperty('expected');
  });

  it('names them in a step of a multi-step scenario and in French too', () => {
    const feature = validationFeature();
    const [validate, reopen] = feature.surfaces[0]!.actions;
    const stepped: Feature = {
      ...feature,
      surfaces: [
        {
          ...feature.surfaces[0]!,
          actions: [
            validate!,
            {
              ...reopen!,
              scenarios: [
                {
                  id: asScenarioId('scn-step-wrong'),
                  name: 'A step expects the wrong value',
                  description: 'The validation step asserts it stayed open.',
                  stateOverrides: [],
                  parameterOverrides: [],
                  steps: [
                    {
                      actionId: asActionId(VALIDATION.validate),
                      parameterOverrides: [],
                      expectedAssertions: [{ path: asStatePath('element.validated'), operator: 'is_false' }]
                    }
                  ],
                  expectedStatus: 'success'
                }
              ]
            }
          ]
        }
      ]
    };
    const en = runScenariosUseCase()({ feature: stepped }).results.find((r) => String(r.scenarioId) === 'scn-step-wrong')!;
    expect(en.summary).toBe('fail. step 0 (Validate an element): 1 assertion did not hold: element.validated is_false nothing, read true');
    const fr = runScenariosUseCase()({ feature: stepped, language: 'fr' }).results.find(
      (r) => String(r.scenarioId) === 'scn-step-wrong'
    )!;
    expect(fr.summary).toContain('element.validated is_false nothing, lu true');
  });
});
