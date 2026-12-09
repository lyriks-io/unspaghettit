/**
 * Shared "wire-shape → typed entity" builders. Single source of truth for
 * how an MCP input record maps to a Scenario / Rule / Invariant. Both the
 * granular tools (`mcp-server/tools/scenario.ts`, `rule.ts`, `invariant.ts`)
 * and the batch op handler (`mcp-server/tools/batch.ts`) call these
 * functions, so any new optional field is added in one place.
 *
 * Before this module: adding a field like `Scenario.expectedTransition`
 * required patching both the granular tool's zod schema + mapping AND the
 * matching batch.ts case. The second one got forgotten (commit `e4f1e00`
 * shipped after the granular fix in `c3c5e63` precisely because of that).
 *
 * Inputs are typed as `Record<string, unknown>` to accept either:
 *   - zod-validated input from a granular tool (already shape-checked)
 *   - raw op records from apply_batch (validated only at the discriminator
 *     level; field-level type guards live here)
 *
 * Reference resolution (`*Ref` → id via the batch's refs map) is the
 * caller's job, the batch handler resolves refs BEFORE calling these,
 * so the builders see only ids.
 */

import type {
  Action,
  ActionExposure
} from '../../src/features/behavior-model/domain/entities/Action';
import type {
  AcceptanceCriterion,
  AcceptanceOutcome,
  CriterionRelation
} from '../../src/features/behavior-model/domain/entities/AcceptanceCriterion';
import { ALL_ACCEPTANCE_OUTCOMES } from '../../src/features/behavior-model/domain/entities/AcceptanceCriterion';
import type {
  Invariant
} from '../../src/features/behavior-model/domain/entities/Invariant';
import type { ReachabilityGoal } from '../../src/features/behavior-model/domain/entities/ReachabilityGoal';
import type { Rule } from '../../src/features/behavior-model/domain/entities/Rule';
import type {
  Scenario,
  ScenarioAssertion,
  ScenarioStep
} from '../../src/features/behavior-model/domain/entities/Scenario';
import type { Effect } from '../../src/features/behavior-model/domain/value-objects/Effect';
import {
  asAcceptanceCriterionId,
  asActionId,
  asEffectId,
  asInvariantId,
  asPersonaId,
  asReachabilityGoalId,
  asRuleId,
  asScenarioId,
  asSurfaceId
} from '../../src/features/behavior-model/domain/value-objects/ids';
import { asStatePath } from '../../src/features/behavior-model/domain/value-objects/StatePath';

type Raw = Record<string, unknown>;

// ─── Shared helpers ─────────────────────────────────────────────────────────

const buildOverrides = (raw: unknown): {
  readonly state: Scenario['stateOverrides'];
  readonly param: Scenario['parameterOverrides'];
} => {
  const r = (raw as Raw) ?? {};
  const state = (Array.isArray(r.stateOverrides) ? r.stateOverrides : []).map(
    (o: unknown) => {
      const x = o as Raw;
      return {
        path: asStatePath(x.path as string),
        value: x.value as Scenario['stateOverrides'][number]['value']
      };
    }
  );
  const param = (Array.isArray(r.parameterOverrides) ? r.parameterOverrides : []).map(
    (o: unknown, idx: number) => {
      const x = o as Raw;
      // Refuse entries without parameterName. Otherwise a slip like
      // `{parameterId: "x"}` (legacy guess) or `{name: "x"}` silently maps
      // to {parameterName: undefined} and the override no-ops at simulate
      // time - invisible until a scenario "passes" by skipping all its
      // assertions because the action got blocked for a missing required
      // param.
      if (typeof x.parameterName !== 'string' || x.parameterName.length === 0) {
        throw new Error(
          `parameterOverrides[${idx}]: parameterName (string) is required. Got ${JSON.stringify(x)}.`
        );
      }
      return {
        parameterName: x.parameterName,
        value: x.value as Scenario['parameterOverrides'][number]['value']
      };
    }
  );
  return { state, param };
};

const buildAssertion = (raw: unknown): ScenarioAssertion => {
  const a = raw as Raw;
  return {
    path: asStatePath(a.path as string),
    operator: a.operator as ScenarioAssertion['operator'],
    ...(a.value !== undefined
      ? { value: a.value as ScenarioAssertion['value'] }
      : {}),
    ...(typeof a.description === 'string' ? { description: a.description } : {})
  };
};

/**
 * Build one scenario step (a preceding action invocation). Reuses
 * `buildOverrides` so the step's parameterOverrides get the same
 * "parameterName is required" guard as scenario-level overrides.
 */
const buildStep = (raw: unknown): ScenarioStep => {
  const x = (raw as Raw) ?? {};
  if (typeof x.actionId !== 'string' || x.actionId.length === 0) {
    throw new Error(
      `scenario step: actionId (string) is required, or actionRef, naming an action ` +
        `minted earlier in the SAME batch (surfaceRef works the same way). ` +
        `Got ${JSON.stringify(x)}.`
    );
  }
  const { param } = buildOverrides(x);
  const expectedAssertions = Array.isArray(x.expectedAssertions)
    ? x.expectedAssertions.map(buildAssertion)
    : undefined;
  return {
    actionId: asActionId(x.actionId),
    ...(typeof x.surfaceId === 'string' ? { surfaceId: asSurfaceId(x.surfaceId) } : {}),
    parameterOverrides: param,
    ...(x.expectedStatus === 'success' || x.expectedStatus === 'blocked'
      ? { expectedStatus: x.expectedStatus as 'success' | 'blocked' }
      : {}),
    ...(expectedAssertions && expectedAssertions.length > 0 ? { expectedAssertions } : {}),
    ...(typeof x.timeAdvance === 'number' ? { timeAdvance: x.timeAdvance } : {}),
    ...(typeof x.description === 'string' ? { description: x.description } : {})
  };
};

const buildSteps = (raw: unknown): readonly ScenarioStep[] | undefined =>
  Array.isArray(raw) ? raw.map(buildStep) : undefined;

// Common pattern: "only set the field if the caller actually sent one".
// `null` is a meaningful value for some fields (e.g. expectedTransition:null
// asserts "no transition fires"), so `!== undefined` is the right guard,
// not truthiness.
const spreadIfPresent = <K extends string, V>(key: K, value: V | undefined) =>
  value === undefined ? {} : ({ [key]: value } as Record<K, V>);

// ─── Scenario ──────────────────────────────────────────────────────────────

/**
 * Build the body of a Scenario (everything except the id) from raw input.
 * The caller mints + supplies the id. Used by add_scenario in both paths.
 */
export const buildScenarioBody = (input: Raw): Omit<Scenario, 'id'> => {
  const ovs = buildOverrides(input);
  const steps = buildSteps(input.steps);
  const expectedAssertions = Array.isArray(input.expectedAssertions)
    ? input.expectedAssertions.map(buildAssertion)
    : undefined;
  const expectedStatus =
    input.expectedStatus === 'success' || input.expectedStatus === 'blocked'
      ? (input.expectedStatus as 'success' | 'blocked')
      : undefined;
  return {
    name: input.name as string,
    ...(input.acceptanceCriterionIds !== undefined ? { acceptanceCriterionIds: input.acceptanceCriterionIds as string[] } : {}),
    ...(typeof input.description === 'string' ? { description: input.description } : {}),
    ...(typeof input.personaId === 'string'
      ? { personaId: asPersonaId(input.personaId) }
      : {}),
    stateOverrides: ovs.state,
    parameterOverrides: ovs.param,
    ...spreadIfPresent('expectedStatus', expectedStatus),
    ...(expectedAssertions && expectedAssertions.length > 0
      ? { expectedAssertions }
      : {}),
    ...(input.expectedTransition !== undefined
      ? {
          expectedTransition:
            input.expectedTransition === null
              ? null
              : asSurfaceId(input.expectedTransition as string)
        }
      : {}),
    ...(typeof input.timeAdvance === 'number' ? { timeAdvance: input.timeAdvance } : {}),
    ...(steps && steps.length > 0 ? { steps } : {})
  };
};

/**
 * Build a Scenario patch from raw input. Only includes keys the caller
 * actually sent, so untouched fields keep their current value when merged.
 * `expectedAssertions: []` clears the existing list; `expectedTransition:null`
 * is a meaningful assertion (no transition expected).
 */
export const buildScenarioPatch = (input: Raw): Partial<Scenario> => {
  const ovs = buildOverrides(input);
  const expectedAssertionsArr = Array.isArray(input.expectedAssertions)
    ? input.expectedAssertions.map(buildAssertion)
    : undefined;
  return {
    ...(input.acceptanceCriterionIds !== undefined ? { acceptanceCriterionIds: input.acceptanceCriterionIds as string[] } : {}),
    ...(typeof input.name === 'string' ? { name: input.name } : {}),
    ...(typeof input.description === 'string' ? { description: input.description } : {}),
    ...(input.personaId !== undefined
      ? {
          personaId:
            input.personaId === null
              ? undefined
              : asPersonaId(input.personaId as string)
        }
      : {}),
    ...(Array.isArray(input.stateOverrides) ? { stateOverrides: ovs.state } : {}),
    ...(Array.isArray(input.parameterOverrides)
      ? { parameterOverrides: ovs.param }
      : {}),
    ...(input.expectedStatus === 'success' || input.expectedStatus === 'blocked'
      ? { expectedStatus: input.expectedStatus as 'success' | 'blocked' }
      : {}),
    ...(expectedAssertionsArr !== undefined
      ? expectedAssertionsArr.length === 0
        ? { expectedAssertions: undefined }
        : { expectedAssertions: expectedAssertionsArr }
      : {}),
    ...(input.expectedTransition !== undefined
      ? {
          expectedTransition:
            input.expectedTransition === null
              ? null
              : asSurfaceId(input.expectedTransition as string)
        }
      : {}),
    // timeAdvance:0 (or null) clears it; a positive number sets it.
    ...(input.timeAdvance !== undefined
      ? { timeAdvance: typeof input.timeAdvance === 'number' && input.timeAdvance > 0 ? input.timeAdvance : undefined }
      : {}),
    // `steps: []` clears the sequence (back to a single-action preset);
    // omitting steps keeps the current value.
    ...(Array.isArray(input.steps)
      ? input.steps.length === 0
        ? { steps: undefined }
        : { steps: buildSteps(input.steps) }
      : {})
  };
};

/** Convenience: build a complete Scenario with an id. */
export const buildScenario = (input: Raw, mintId: () => string): Scenario => ({
  id: asScenarioId(mintId()),
  ...buildScenarioBody(input)
});

// ─── Rule ──────────────────────────────────────────────────────────────────

/**
 * Build a Rule from raw input. Mints both the rule id AND the effect id
 * (since rule.effect is part of the rule shape, if the input didn't carry
 * an effect.id we need to mint one here).
 */
export const buildRule = (input: Raw, mintId: () => string): Rule => {
  const effect = (input.effect as Raw) ?? {};
  return {
    id: asRuleId(mintId()),
    category: input.category as Rule['category'],
    condition: input.condition as Rule['condition'],
    effect: {
      ...(effect as object),
      id: asEffectId(((effect.id as string | undefined) ?? mintId()))
    } as Rule['effect'],
    ...(typeof input.description === 'string' ? { description: input.description } : {})
  };
};

/**
 * Build a Rule patch. The caller supplies the existing rule so we can
 * preserve the effect's id when the patch only sends partial effect fields.
 * Granular tools always pass an existing rule; the batch handler does too
 * since updates go through updateRuleOn{Surface,Capability} after a find.
 */
export const buildRulePatch = (input: Raw, existing: Rule): Rule => ({
  ...existing,
  ...(input.category !== undefined ? { category: input.category as Rule['category'] } : {}),
  ...(input.condition !== undefined
    ? { condition: input.condition as Rule['condition'] }
    : {}),
  ...(input.effect !== undefined
    ? {
        effect: {
          ...(input.effect as object),
          id: asEffectId(
            ((input.effect as { id?: string }).id ?? String(existing.effect.id))
          )
        } as Rule['effect']
      }
    : {}),
  ...(typeof input.description === 'string' ? { description: input.description } : {})
});

// ─── Invariant ──────────────────────────────────────────────────────────────

/**
 * An Invariant is { name, condition, message }: `condition` is the property that
 * must ALWAYS hold. Authors reaching for an implication routinely invent a field
 * for the consequent (`mustHold`, `then`, …) — and because this builder
 * cherry-picks known fields, that field is silently DROPPED. The invariant then
 * collapses to "the antecedent must always be true", the exact inverse of the
 * intent, and starts firing on legal data. Nothing downstream can catch it: by
 * the time the validator sees the entity, the evidence is gone. So it has to be
 * caught here, against the raw input, before the cherry-pick erases it.
 *
 * Throwing (rather than dropping) matches buildRule's stance on a missing
 * effect, and surfaces through apply_batch as `op[N] (add_*_invariant): …`.
 */
const INVARIANT_CONSEQUENT_KEYS = ['mustHold', 'then', 'implies', 'ensure'];

const rejectFabricatedConsequent = (input: Raw): void => {
  const stray = INVARIANT_CONSEQUENT_KEYS.filter((k) => input[k] !== undefined);
  if (stray.length === 0) return;
  throw new Error(
    `invariant has no ${stray.map((k) => `"${k}"`).join('/')} field — an invariant is { name, condition, message } and its condition must ALWAYS hold, so a separate consequent would be dropped and silently invert the invariant into "the antecedent must always be true". Write "A implies B" as condition: { kind: "any", conditions: [{ kind: "not", condition: A }, B] }.`
  );
};

export const buildInvariant = (input: Raw, mintId: () => string): Invariant => {
  rejectFabricatedConsequent(input);
  return {
    id: asInvariantId(mintId()),
    name: input.name as string,
    condition: input.condition as Invariant['condition'],
    message: input.message as string,
    ...(typeof input.description === 'string' ? { description: input.description } : {})
  };
};

/** Build an Invariant patch. Caller supplies existing for id preservation. */
export const buildInvariantPatch = (input: Raw): Partial<Invariant> => {
  rejectFabricatedConsequent(input);
  return buildInvariantPatchBody(input);
};

const buildInvariantPatchBody = (input: Raw): Partial<Invariant> => ({
  ...(typeof input.name === 'string' ? { name: input.name } : {}),
  ...(input.condition !== undefined
    ? { condition: input.condition as Invariant['condition'] }
    : {}),
  ...(typeof input.message === 'string' ? { message: input.message } : {}),
  ...(typeof input.description === 'string' ? { description: input.description } : {})
});

// ─── Reachability goal ────────────────────────────────────────────────────────

export const buildReachabilityGoal = (input: Raw, mintId: () => string): ReachabilityGoal => ({
  id: asReachabilityGoalId(mintId()),
  name: input.name as string,
  kind: input.kind as ReachabilityGoal['kind'],
  condition: input.condition as ReachabilityGoal['condition'],
  ...(typeof input.message === 'string' ? { message: input.message } : {}),
  ...(typeof input.description === 'string' ? { description: input.description } : {})
});

/** Build a ReachabilityGoal patch (id preserved by the caller). */
export const buildReachabilityGoalPatch = (input: Raw): Partial<ReachabilityGoal> => ({
  ...(typeof input.name === 'string' ? { name: input.name } : {}),
  ...(typeof input.kind === 'string' ? { kind: input.kind as ReachabilityGoal['kind'] } : {}),
  ...(input.condition !== undefined
    ? { condition: input.condition as ReachabilityGoal['condition'] }
    : {}),
  ...(typeof input.message === 'string' ? { message: input.message } : {}),
  ...(typeof input.description === 'string' ? { description: input.description } : {})
});

// ─── Acceptance criterion ─────────────────────────────────────────────────────
// Feature-level prose acceptance test (Given/When/Then). Lenient by design: the
// only hard requirement (enforced by the validator) is a non-empty title;
// given/when/then default to "" and expectedOutcome is repaired to "success"
// when absent or not one of the three allowed values, so a malformed input can
// never reach disk as an out-of-enum outcome.

const asAcceptanceOutcome = (raw: unknown): AcceptanceOutcome =>
  ALL_ACCEPTANCE_OUTCOMES.includes(raw as AcceptanceOutcome)
    ? (raw as AcceptanceOutcome)
    : 'success';

const asProse = (raw: unknown): string => (typeof raw === 'string' ? raw : '');

// Status and relations are passed through as written, like the action actor:
// the vocabulary, the resolution of `criterionId` and the no-self / no-duplicate
// rules are enforced once, by the feature validator, so a batch and a granular
// call are refused with the same sentence. Only the SHAPE is settled here, so a
// stray key on a relation never reaches disk.

const buildCriterionRelation = (raw: unknown): CriterionRelation => {
  const r = (raw ?? {}) as Raw;
  return {
    kind: r.kind as CriterionRelation['kind'],
    criterionId: typeof r.criterionId === 'string' ? r.criterionId : '',
    ...(typeof r.featureId === 'string' && r.featureId.length > 0
      ? { featureId: r.featureId }
      : {}),
    ...(typeof r.note === 'string' && r.note.length > 0 ? { note: r.note } : {})
  };
};

/** `status` for a new criterion, or nothing when the caller did not name one. */
const buildCriterionStatus = (input: Raw): Pick<AcceptanceCriterion, 'status'> =>
  typeof input.status === 'string' && input.status.length > 0
    ? { status: input.status as AcceptanceCriterion['status'] }
    : {};

/** `relations` for a new criterion. An empty list is the same as none, so it is not stored. */
const buildCriterionRelations = (input: Raw): Pick<AcceptanceCriterion, 'relations'> =>
  Array.isArray(input.relations) && input.relations.length > 0
    ? { relations: input.relations.map(buildCriterionRelation) }
    : {};

export const buildAcceptanceCriterion = (
  input: Raw,
  mintId: () => string
): AcceptanceCriterion => ({
  id: asAcceptanceCriterionId(mintId()),
  title: typeof input.title === 'string' ? input.title : '',
  given: asProse(input.given),
  when: asProse(input.when),
  then: asProse(input.then),
  expectedOutcome: asAcceptanceOutcome(input.expectedOutcome),
  ...(typeof input.relatedSurfaceId === 'string' && input.relatedSurfaceId.length > 0
    ? { relatedSurfaceId: input.relatedSurfaceId }
    : {}),
  ...(typeof input.description === 'string' ? { description: input.description } : {}),
  ...buildCriterionStatus(input),
  ...buildCriterionRelations(input)
});

/** Build an AcceptanceCriterion patch. Only keys the caller sent are included. */
export const buildAcceptanceCriterionPatch = (input: Raw): Partial<AcceptanceCriterion> => ({
  ...(typeof input.title === 'string' ? { title: input.title } : {}),
  ...(typeof input.given === 'string' ? { given: input.given } : {}),
  ...(typeof input.when === 'string' ? { when: input.when } : {}),
  ...(typeof input.then === 'string' ? { then: input.then } : {}),
  ...(input.expectedOutcome !== undefined
    ? { expectedOutcome: asAcceptanceOutcome(input.expectedOutcome) }
    : {}),
  // `relatedSurfaceId: null` clears the link; a non-empty string sets it.
  ...(input.relatedSurfaceId !== undefined
    ? {
        relatedSurfaceId:
          typeof input.relatedSurfaceId === 'string' && input.relatedSurfaceId.length > 0
            ? input.relatedSurfaceId
            : undefined
      }
    : {}),
  ...(typeof input.description === 'string' ? { description: input.description } : {}),
  // `status: null` clears it back to the default (active); a string sets it.
  ...(input.status === null || input.status === ''
    ? { status: undefined }
    : typeof input.status === 'string'
      ? { status: input.status as AcceptanceCriterion['status'] }
      : {}),
  // `relations` is a full replacement; `relations: []` (or null) clears them.
  ...(input.relations === null
    ? { relations: undefined }
    : Array.isArray(input.relations)
      ? {
          relations:
            input.relations.length > 0 ? input.relations.map(buildCriterionRelation) : undefined
        }
      : {})
});

// ─── Action actor ──────────────────────────────────────────────────────────
//
// Who fires an action (`user | system | schedule | event`). The add form sets it
// when given; the update form also accepts `null`, which clears it back to the
// derived default (`event` on a handler, `user` otherwise). The value is passed
// through as written: the vocabulary is enforced once, by the feature validator,
// so a batch and a granular call are refused with the same sentence.

/** `{ actor }` for a new action, or nothing when the caller did not name one. */
export const buildActionActor = (input: Raw): Pick<Action, 'actor'> =>
  typeof input.actor === 'string' && input.actor.length > 0
    ? { actor: input.actor as Action['actor'] }
    : {};

/** The `actor` part of an action patch. `null` (or '') clears; absent leaves it. */
export const buildActionActorPatch = (input: Raw): Pick<Action, 'actor'> | Record<string, never> =>
  input.actor === null || input.actor === ''
    ? { actor: undefined }
    : typeof input.actor === 'string'
      ? { actor: input.actor as Action['actor'] }
      : {};

// ─── Action exposure ───────────────────────────────────────────────────────
//
// The channel an action is reachable through (`ui | api | mcp | cli`), the
// operation that channel knows it by, or `withheld: { reason }` when the action
// is kept off that channel on purpose. Values are passed through as written:
// the vocabulary and the pairing rules are enforced once, by the feature
// validator, so a batch and a granular call are refused with the same sentence.

/** A new exposure under `id`, with only the fields the caller named. */
export const buildActionExposure = (input: Raw, id: string): ActionExposure =>
  ({
    id,
    channel: input.channel,
    ...(input.operation !== undefined && input.operation !== null
      ? {
          operation: typeof input.operation === 'string' ? input.operation.trim() : input.operation
        }
      : {}),
    ...(input.withheld !== undefined && input.withheld !== null ? { withheld: input.withheld } : {})
  }) as unknown as ActionExposure;

/**
 * `current` with the caller's changes. `operation:null` and `withheld:null`
 * clear (the latter turns a withheld exposure back into an offered one); an
 * absent field is kept. Returns null when nothing was named.
 */
export const patchActionExposure = (current: ActionExposure, input: Raw): ActionExposure | null => {
  let touched = false;
  const next: Record<string, unknown> = { ...current };
  if (input.channel !== undefined) {
    next.channel = input.channel;
    touched = true;
  }
  for (const field of ['operation', 'withheld'] as const) {
    if (input[field] === undefined) continue;
    touched = true;
    if (input[field] === null || input[field] === '') delete next[field];
    else
      next[field] =
        field === 'operation' && typeof input[field] === 'string'
          ? (input[field] as string).trim()
          : input[field];
  }
  return touched ? (next as unknown as ActionExposure) : null;
};

// Re-export the effect-id helper so batch.ts builders can reuse it without
// importing from a deep value-object path.
export { asEffectId as mintEffectId } from '../../src/features/behavior-model/domain/value-objects/ids';
// Same for the Effect type so callers can type their effect builders.
export type { Effect };
