import { createHash } from 'node:crypto';
import {
  callableParameterNames,
  type Action
} from '$features/behavior-model/domain/entities/Action';
import type { Feature } from '$features/behavior-model/domain/entities/Feature';
import type { Persona } from '$features/behavior-model/domain/entities/Persona';
import type {
  Scenario,
  ScenarioAssertion
} from '$features/behavior-model/domain/entities/Scenario';
import type { Surface } from '$features/behavior-model/domain/entities/Surface';
import { readPath, type StateSnapshot } from '$features/behavior-model/domain/value-objects/StatePath';
import { evaluateExpression, isExpression } from '$features/behavior-model/domain/value-objects/Expression';
import type { StateValue } from '$features/behavior-model/domain/value-objects/StateValue';
import type { Invariant } from '$features/behavior-model/domain/entities/Invariant';
import { otherFeatureSeeder } from '$features/behavior-model/domain/services/StateSnapshot';
import { advanceClock } from '$features/behavior-model/domain/value-objects/SimulationClock';
import {
  fillDefaults,
  type ParameterError,
  type ParameterValues
} from '$features/behavior-model/domain/services/ParameterValidator';
import type { InvariantViolation } from '$features/behavior-model/domain/services/InvariantChecker';
import { evaluateCondition } from '$features/behavior-model/domain/services/RuleEvaluator';
import {
  applyPersonaToParameters,
  applyPersonaToSnapshot
} from '$features/behavior-model/domain/services/PersonaApplier';
import {
  applyScenarioToParameters,
  applyScenarioToSnapshot
} from '$features/behavior-model/domain/services/ScenarioApplier';
import type {
  ActionId,
  ScenarioId,
  SurfaceId
} from '$features/behavior-model/domain/value-objects/ids';
import { scenarioExercises } from '$features/simulator/domain/ScenarioScope';
import { simulate } from '$features/simulator/domain/SimulatorEngine';
import type { EvaluatedRuleRecord } from '$features/simulator/domain/SimulationResult';

import { NBSP, quoteName, type ReportLanguage } from '$shared/language';

/** French plural: the singular up to 1, the plural from 2. */
const frPlural = (n: number, one: string, many: string): string => (n >= 2 ? many : one);

export type ScenarioAssertionResult = {
  readonly path: string;
  readonly operator: ScenarioAssertion['operator'];
  /**
   * Whether the assertion held against the post-simulation snapshot.
   * `null` means the assertion was skipped because the action was blocked
   * before its success effects could land. Comparing a held/unheld state
   * value to "what should be there on success" is meaningless when no
   * effects ran, so the runner reports skipped explicitly instead of
   * silently evaluating against the unchanged snapshot.
   */
  readonly held: boolean | null;
  readonly skipped?: boolean;
  readonly description?: string;
  /**
   * On an assertion that did not hold only: the value it expected (an
   * expression resolved against the same snapshot, parameters and constants)
   * and the value the state path held (`null` when the path held nothing),
   * so a failure names what was wrong instead of counting it.
   */
  readonly expected?: StateValue | null;
  readonly actual?: StateValue | null;
};

/** One value as a failure reason reads it: JSON, `nothing` for a missing one. */
const shownValue = (value: StateValue | null | undefined): string =>
  value === null || value === undefined ? 'nothing' : JSON.stringify(value);

/**
 * The assertions that did not hold, each named by its state path, its
 * operator, the value expected and the value read: what a failure reason adds
 * after its count, so the reader can tell which assertion failed and why.
 */
export const failedAssertionDetail = (
  assertions: readonly ScenarioAssertionResult[],
  language: 'en' | 'fr' = 'en'
): string =>
  assertions
    .filter((a) => !a.skipped && !a.held)
    .map((a) =>
      language === 'fr'
        ? `${a.path} ${a.operator} ${shownValue(a.expected)}, lu ${shownValue(a.actual)}`
        : `${a.path} ${a.operator} ${shownValue(a.expected)}, read ${shownValue(a.actual)}`
    )
    .join('; ');

/**
 * Outcome of one preceding step in a multi-step scenario. Each step replays a
 * real action through the simulator; `pass` is false if its status didn't
 * match `expectedStatus` (defaulting to "success") or any of its assertions
 * failed. A failing step fails the whole scenario.
 */
export type ScenarioStepResult = {
  readonly index: number;
  readonly surfaceId: SurfaceId;
  readonly actionId: ActionId;
  readonly actionName: string;
  readonly description: string | null;
  readonly actualStatus: 'success' | 'blocked';
  readonly expectedStatus: 'success' | 'blocked';
  readonly statusMatches: boolean;
  readonly assertions: readonly ScenarioAssertionResult[];
  readonly parameterErrors: readonly ParameterError[];
  readonly invariantViolations: readonly InvariantViolation[];
  readonly pass: boolean;
  readonly summary: string;
};

export type ScenarioRunResult = {
  readonly surfaceId: SurfaceId;
  readonly actionId: ActionId;
  readonly actionName: string;
  readonly scenarioId: ScenarioId;
  readonly scenarioName: string;
  readonly personaId: string | null;
  readonly personaName: string | null;
  /** Pass when status matches expectedStatus AND every assertion holds AND the transition target matches expectedTransition (if set). */
  readonly pass: boolean;
  readonly actualStatus: 'success' | 'blocked';
  readonly expectedStatus: 'success' | 'blocked' | null;
  readonly statusMatches: boolean;
  readonly assertions: readonly ScenarioAssertionResult[];
  /**
   * Results of the preceding steps for a multi-step scenario, in run order.
   * Empty for classic single-action scenarios. The overall `pass` is false if
   * any step failed.
   */
  readonly steps: readonly ScenarioStepResult[];
  /**
   * Result of the optional `expectedTransition` check. `null` means the
   * scenario did not specify an expected transition (most cases). Otherwise
   * `{ expected, actual, matches }` so the caller sees exactly what the
   * simulator landed on. Necessary to verify routing/wizard features that
   * branch via conditional `transition_surface` effects.
   */
  readonly transitionCheck: {
    readonly expected: SurfaceId | null;
    readonly actual: SurfaceId | null;
    readonly matches: boolean;
  } | null;
  /**
   * Parameter validation errors. When non-empty, the simulator never reached
   * rule evaluation. The inputs were rejected up-front. Surface so callers
   * don't have to guess "why did this come back blocked?" when the rules say
   * it should pass.
   */
  readonly parameterErrors: readonly ParameterError[];
  /** Invariants violated after effects ran. */
  readonly invariantViolations: readonly InvariantViolation[];
  /** Short human-readable summary suitable for CI output. */
  readonly summary: string;
  /** The rules the subject action evaluated, in order: which branch the scenario takes. */
  readonly evaluatedRules?: readonly EvaluatedRuleRecord[];
  /** The declared outcome the subject action resolved to, when it has outcomes. */
  readonly outcomeId?: string;
};

export type RunScenariosInput = {
  readonly feature: Feature;
  readonly surfaceId?: SurfaceId;
  readonly actionId?: ActionId;
  /**
   * Sibling features in the same project. Passed to the simulator so the
   * cascade can find handlers declared in other features (e.g. an audit
   * logger in feature B reacting to an event from feature A). Caller loads
   * these via projectRepo when running scenarios with a project context.
   */
  readonly projectFeatures?: readonly Feature[];
  /**
   * The invariants of the project the feature belongs to (they read state any
   * of its features declares). Every scenario holds them the way it holds the
   * feature's own, at every step and at the action it tests, so a scenario that
   * breaks one fails here exactly as it fails in a step-by-step simulation; the
   * other features' state then starts from their defaults, the checked
   * feature's own declaration winning (startingDeclarations).
   */
  readonly projectInvariants?: readonly Invariant[];
  /**
   * The language the project's spec is written in: each result's `summary`
   * follows it (a reader relays it as is). Statuses, names and assertion paths
   * stay the model's own. Default English.
   */
  readonly language?: ReportLanguage;
  /**
   * Run only the scenarios that exercise one of these actions: the ones that
   * test it, and the multi-step ones that replay it on the way to another
   * action. Used after a write, where the rest of the suite cannot have moved.
   * Omit to run everything the surface/action filters let through.
   */
  readonly exercisingActionIds?: ReadonlySet<string>;
  /**
   * Stop after this many scenarios, in model order. The output then says
   * `truncated`, so a partial run is never read as a whole one.
   */
  readonly limit?: number;
};

export type RunScenariosOutput = {
  readonly featureId: string;
  readonly featureName: string;
  readonly total: number;
  readonly passed: number;
  readonly failed: number;
  readonly results: readonly ScenarioRunResult[];
  /** Present (and true) only when `limit` cut the run short. */
  readonly truncated?: boolean;
};

/**
 * Evaluate a scenario's expectedAssertions against a post-simulation snapshot.
 * Shared by the subject action and by each multi-step step. On a `blocked`
 * status every assertion is reported `held: null, skipped: true`: comparing
 * "state after success" to a snapshot where no success effects ran is
 * meaningless, so the runner skips explicitly instead of silently evaluating
 * against the untouched snapshot.
 */
const evaluateAssertions = (
  assertions: readonly ScenarioAssertion[],
  status: 'success' | 'blocked',
  snapshot: StateSnapshot,
  params: ParameterValues,
  constants: ConstantValues
): ScenarioAssertionResult[] =>
  assertions.map((a) => {
    if (status === 'blocked') {
      return {
        path: String(a.path),
        operator: a.operator,
        held: null,
        skipped: true,
        ...(a.description ? { description: a.description } : {})
      };
    }
    // Guard a malformed assertion that carries no state path (untyped scenario
    // data can deserialize with `path: undefined`). Evaluating it would call
    // `readPath(undefined)` → `undefined.split('.')` and crash the WHOLE
    // feature's run. Report it as not-held with a clear path string instead, so
    // one bad assertion fails just its own scenario rather than the run.
    const rawPath: unknown = a.path;
    if (typeof rawPath !== 'string' || rawPath.length === 0) {
      return {
        path: String(a.path),
        operator: a.operator,
        held: false,
        ...(a.description ? { description: a.description } : {})
      };
    }
    const held = evaluateCondition(
      { left: a.path, operator: a.operator, right: a.value },
      snapshot,
      params,
      constants
    );
    if (held) {
      return {
        path: rawPath,
        operator: a.operator,
        held,
        ...(a.description ? { description: a.description } : {})
      };
    }
    // What did not hold is named: the value expected and the value read.
    const expected = isExpression(a.value)
      ? evaluateExpression(a.value, { snapshot, parameters: params, constants })
      : a.value;
    return {
      path: rawPath,
      operator: a.operator,
      held,
      ...(a.description ? { description: a.description } : {}),
      expected: expected ?? null,
      actual: readPath(snapshot, a.path) ?? null
    };
  });

type ConstantValues = { readonly [name: string]: StateValue };

/**
 * The feature's named constants by name, so an assertion compared with
 * `{ kind: 'const', name }` reads the declared value, as the rules and the
 * effects the scenario runs do.
 */
const constantValues = (feature: Feature): ConstantValues => {
  const out: { [name: string]: StateValue } = {};
  for (const c of feature.constants ?? []) out[c.name] = c.value;
  return out;
};

/**
 * The other features' state a scenario starts from when project invariants
 * read it (seedOtherFeatureDefaults): the checked feature starts from its own
 * values, as in every other engine. Prepared once for a run: every scenario
 * of the feature is seeded with the same other features.
 */
type StartingSeed = (snapshot: StateSnapshot) => StateSnapshot;

const otherFeaturesSeed = (feature: Feature, others: readonly Feature[] | undefined): StartingSeed =>
  others && others.length > 0
    ? otherFeatureSeeder(
        feature.surfaces.flatMap((s) => s.stateDefinitions),
        others
          .filter((other) => other.id !== feature.id)
          .flatMap((other) => other.surfaces.flatMap((s) => s.stateDefinitions))
      )
    : (snapshot) => snapshot;

const runOne = (
  surface: Surface,
  action: Action,
  scenario: Scenario,
  feature: Feature,
  projectFeatures: readonly Feature[] | undefined,
  seedOtherFeatures: StartingSeed,
  language: ReportLanguage = 'en',
  projectInvariants: readonly Invariant[] = []
): ScenarioRunResult => {
  const invariants = [...(feature.featureInvariants ?? []), ...projectInvariants];
  const constants = constantValues(feature);
  const fr = language === 'fr';
  const persona: Persona | null =
    scenario.personaId !== undefined
      ? feature.personas.find((p) => p.id === scenario.personaId) ?? null
      : null;
  if (scenario.personaId !== undefined && persona === null) {
    throw new Error(
      `Scenario ${scenario.id} references unknown personaId "${String(scenario.personaId)}"`
    );
  }
  // Start with an empty snapshot. Same as the editor's "run with defaults"
  // flow. Persona overrides apply first as the user baseline, scenario state
  // overrides apply on top, then the simulator fills any remaining declared
  // paths from stateDefinition defaults.
  const personaSnapshot = persona ? applyPersonaToSnapshot(persona, {}) : {};
  const personaParams: ParameterValues = persona
    ? applyPersonaToParameters(persona, action, {})
    : {};
  const baseSnapshot = seedOtherFeatures(applyScenarioToSnapshot(scenario, personaSnapshot));

  // Replay any preceding steps, threading the resulting snapshot forward.
  // Each step is a real simulate() call (not a fake state poke), so the
  // cross-action wiring — emitted events, the event cascade, shared state —
  // is exercised on the way to the subject action.
  const stepResults: ScenarioStepResult[] = [];
  let snapshot: StateSnapshot = baseSnapshot;
  for (const [index, step] of (scenario.steps ?? []).entries()) {
    const stepSurface =
      step.surfaceId === undefined
        ? surface
        : feature.surfaces.find((s) => s.id === step.surfaceId);
    const stepAction = stepSurface?.actions.find((a) => a.id === step.actionId);
    if (!stepSurface || !stepAction) {
      throw new Error(
        `Scenario ${scenario.id} step ${index} references unknown ${
          !stepSurface
            ? `surfaceId "${String(step.surfaceId)}"`
            : `actionId "${String(step.actionId)}"`
        }`
      );
    }
    const stepPersonaParams: ParameterValues = persona
      ? applyPersonaToParameters(persona, stepAction, {})
      : {};
    const stepParamNames = callableParameterNames(stepAction);
    const stepOverrideParams: { [k: string]: ParameterValues[string] } = {};
    for (const ov of step.parameterOverrides) {
      if (stepParamNames.has(ov.parameterName)) {
        stepOverrideParams[ov.parameterName] = ov.value;
      }
    }
    const stepParams: ParameterValues = { ...stepPersonaParams, ...stepOverrideParams };
    // Advance the clock before this step runs so "let N pass, then act" is a
    // first-class arrange primitive rather than a manual set_state poke.
    if (step.timeAdvance !== undefined && step.timeAdvance !== 0) {
      snapshot = advanceClock(snapshot, step.timeAdvance);
    }
    const stepResult = simulate({
      surface: stepSurface,
      action: stepAction,
      snapshot,
      parameters: stepParams,
      featureInvariants: invariants,
      feature,
      ...(projectFeatures ? { projectFeatures } : {})
    });
    // Thread forward. A rule-refused step lands nothing, so its nextState is
    // the state before it. A step refused by an invariant reports, as its
    // nextState, the broken state it would have left: it must not carry into
    // the next step (a refused overdraft would leave the balance negative for
    // every step after it), so the state before the step goes on, as in a
    // step-by-step simulation.
    snapshot =
      stepResult.invariantViolations.length > 0 ? stepResult.previousState : stepResult.nextState;
    const stepStatus: 'success' | 'blocked' =
      stepResult.status === 'blocked' ? 'blocked' : 'success';
    const stepExpected = step.expectedStatus ?? 'success';
    const stepStatusMatches = stepStatus === stepExpected;
    const stepFilled = fillDefaults(stepAction.parameters, stepParams);
    const stepAssertions = evaluateAssertions(
      step.expectedAssertions ?? [],
      stepStatus,
      stepResult.nextState,
      stepFilled,
      constants
    );
    const stepAssertionsHold = stepAssertions.every((a) => a.skipped || a.held);
    const stepPass = stepStatusMatches && stepAssertionsHold;
    const stepFailedAssertions = stepAssertions.filter(
      (a) => !a.skipped && !a.held
    ).length;
    stepResults.push({
      index,
      surfaceId: stepSurface.id,
      actionId: stepAction.id,
      actionName: stepAction.name,
      description: step.description ?? null,
      actualStatus: stepStatus,
      expectedStatus: stepExpected,
      statusMatches: stepStatusMatches,
      assertions: stepAssertions,
      parameterErrors: stepResult.parameterErrors,
      invariantViolations: stepResult.invariantViolations,
      pass: stepPass,
      summary: fr
        ? stepPass
          ? `réussite. ${stepStatus}`
          : !stepStatusMatches
            ? `le statut était ${stepStatus} alors que ${stepExpected} était attendu`
            : `${stepFailedAssertions}${NBSP}${frPlural(stepFailedAssertions, 'assertion non vérifiée', 'assertions non vérifiées')}${NBSP}: ${failedAssertionDetail(stepAssertions, 'fr')}`
        : stepPass
          ? `pass. ${stepStatus}`
          : !stepStatusMatches
            ? `status was ${stepStatus} but expected ${stepExpected}`
            : `${stepFailedAssertions} assertion${stepFailedAssertions === 1 ? '' : 's'} did not hold: ${failedAssertionDetail(stepAssertions)}`
    });
  }

  const scenarioParams = applyScenarioToParameters(scenario, action, {});
  const baseParams: ParameterValues = { ...personaParams, ...scenarioParams };

  // Advance the clock before the subject action so a single-action scenario can
  // verify "expired once enough time has passed" without a Tick action.
  if (scenario.timeAdvance !== undefined && scenario.timeAdvance !== 0) {
    snapshot = advanceClock(snapshot, scenario.timeAdvance);
  }

  const result = simulate({
    surface,
    action,
    snapshot,
    parameters: baseParams,
    featureInvariants: invariants,
    feature,
    ...(projectFeatures ? { projectFeatures } : {})
  });

  // Assertions read the post-simulation snapshot. `nextState` reflects applied
  // effects on success runs; on blocked runs no set_state landed, so
  // expectedAssertions are skipped (see evaluateAssertions) rather than
  // evaluated against the untouched snapshot.
  const filledParams = fillDefaults(action.parameters, baseParams);
  const finalSnapshot = result.nextState;
  const actualStatus: 'success' | 'blocked' =
    result.status === 'blocked' ? 'blocked' : 'success';

  const assertions = evaluateAssertions(
    scenario.expectedAssertions ?? [],
    actualStatus,
    finalSnapshot,
    filledParams,
    constants
  );

  const expectedStatus = scenario.expectedStatus ?? null;
  const statusMatches = expectedStatus === null || expectedStatus === actualStatus;
  // Only consider non-skipped assertions when computing pass: a blocked
  // scenario expecting "blocked" should pass on status alone.
  const assertionsHold = assertions.every((a) => a.skipped || a.held);
  // Silent-pass guard: a scenario that authored expectedAssertions but had
  // every one skip (because the action got blocked) AND didn't explicitly
  // set expectedStatus: "blocked" hasn't actually verified anything. Without
  // this check the scenario "passes" by vacuous truth - masking authoring
  // bugs (typo'd parameterName, missing required param, accidentally
  // permissive overrides).
  const allAssertionsSkipped =
    assertions.length > 0 && assertions.every((a) => a.skipped);
  const silentSkipFail =
    allAssertionsSkipped && expectedStatus !== 'blocked';
  // Transition check: only meaningful when the scenario opts in via
  // `expectedTransition`. When set, the actual transition target must match
  // (including expected===null meaning "no transition should fire"). When
  // the action was blocked, skip the check entirely, a blocked action
  // can still record a transition (rules with transition_surface fire
  // even when blocked), but the meaning of "expected transition on
  // success" is unclear in that case, so we treat it like skipped
  // assertions and only fail on the status mismatch.
  const transitionCheck =
    scenario.expectedTransition === undefined
      ? null
      : actualStatus === 'blocked'
        ? {
            expected: scenario.expectedTransition,
            actual: result.transition,
            // When blocked, we don't penalize on transition mismatch.
            matches: true
          }
        : {
            expected: scenario.expectedTransition,
            actual: result.transition,
            matches: scenario.expectedTransition === result.transition
          };
  const transitionOk = transitionCheck === null || transitionCheck.matches;
  // A multi-step scenario only passes if every preceding step passed: a step
  // that blocks unexpectedly means the subject action ran against state that
  // was never legitimately reached, so the whole flow is invalid.
  const stepsPass = stepResults.every((s) => s.pass);
  const firstFailedStep = stepResults.find((s) => !s.pass);
  const pass =
    stepsPass && statusMatches && assertionsHold && transitionOk && !silentSkipFail;

  /** The same summary in French: statuses, names and parameter reasons kept as the engine gives them. */
  const frenchSummary = (): string => {
    const failed = assertions.filter((a) => !a.skipped && !a.held).length;
    const evaluated = assertions.filter((a) => !a.skipped).length;
    const skipped = assertions.length - evaluated;
    const params =
      result.parameterErrors.length > 0
        ? ` (validation des paramètres refusée${NBSP}: ${result.parameterErrors
            .map((e) => `${e.parameterName}. ${e.reason}`)
            .join(`${NBSP}; `)})`
        : '';
    const broken =
      result.invariantViolations.length > 0
        ? ` (invariants enfreints${NBSP}: ${result.invariantViolations
            .map((v) => quoteName('fr', v.invariantName))
            .join(', ')})`
        : '';
    if (pass) {
      const stepsOk =
        stepResults.length > 0
          ? `${stepResults.length}${NBSP}${frPlural(stepResults.length, 'étape réussie', 'étapes réussies')}, `
          : '';
      const held =
        evaluated > 0
          ? `, ${evaluated}${NBSP}${frPlural(evaluated, 'assertion vérifiée', 'assertions vérifiées')}`
          : '';
      const skippedText =
        skipped > 0
          ? `, ${skipped}${NBSP}${frPlural(skipped, 'ignorée', 'ignorées')} (l'action a été bloquée)`
          : '';
      return `réussite. ${stepsOk}${actualStatus}${held}${skippedText}`;
    }
    if (!stepsPass && firstFailedStep) {
      return `échec. étape ${firstFailedStep.index} (${firstFailedStep.actionName})${NBSP}: ${firstFailedStep.summary}`;
    }
    if (!statusMatches) {
      return `échec. le statut était ${actualStatus} alors que ${expectedStatus} était attendu${params}${broken}`;
    }
    if (!transitionOk) {
      return `échec. transition inattendue${
        transitionCheck && !transitionCheck.matches
          ? ` (la transition a mené à ${String(transitionCheck.actual)} alors que ${String(transitionCheck.expected)} était attendu)`
          : ''
      }`;
    }
    if (silentSkipFail) {
      const all =
        assertions.length >= 2
          ? `les ${assertions.length}${NBSP}assertions ont été ignorées`
          : `l'assertion a été ignorée`;
      return `échec. l'action a été bloquée, donc ${all}. Mettez expectedStatus:"blocked" si le blocage est voulu${NBSP}; sinon, corrigez le scénario pour que l'action s'exécute.${params}${broken}`;
    }
    return `échec. ${failed}/${evaluated}${NBSP}${frPlural(evaluated, 'assertion non vérifiée', 'assertions non vérifiées')}${NBSP}: ${failedAssertionDetail(assertions, 'fr')}${broken}`;
  };
  const failedAssertionCount = assertions.filter((a) => !a.skipped && !a.held).length;
  const paramErrorBlurb =
    result.parameterErrors.length > 0
      ? ` (parameter validation rejected: ${result.parameterErrors
          .map((e) => `${e.parameterName}. ${e.reason}`)
          .join('; ')})`
      : '';
  const invariantBlurb =
    result.invariantViolations.length > 0
      ? ` (invariant violations: ${result.invariantViolations
          .map((v) => v.invariantName)
          .join(', ')})`
      : '';
  const evaluatedAssertionCount = assertions.filter((a) => !a.skipped).length;
  const skippedAssertionCount = assertions.length - evaluatedAssertionCount;
  const skippedBlurb =
    skippedAssertionCount > 0
      ? `, ${skippedAssertionCount} skipped (action was blocked)`
      : '';
  const transitionBlurb =
    transitionCheck && !transitionCheck.matches
      ? ` (transition went to ${String(transitionCheck.actual)} but expected ${String(transitionCheck.expected)})`
      : '';
  const stepPrefix =
    stepResults.length > 0
      ? `${stepResults.length} step${stepResults.length === 1 ? '' : 's'} ok, `
      : '';
  const summary = fr
    ? frenchSummary()
    : pass
    ? `pass. ${stepPrefix}${actualStatus}${evaluatedAssertionCount > 0 ? `, ${evaluatedAssertionCount} assertion${evaluatedAssertionCount === 1 ? '' : 's'} held` : ''}${skippedBlurb}`
    : `fail. ${
        !stepsPass && firstFailedStep
          ? `step ${firstFailedStep.index} (${firstFailedStep.actionName}): ${firstFailedStep.summary}`
          : !statusMatches
            ? `status was ${actualStatus} but expected ${expectedStatus}${paramErrorBlurb}${invariantBlurb}`
            : !transitionOk
              ? `transition mismatch${transitionBlurb}`
              : silentSkipFail
                ? `action was blocked so all ${assertions.length} assertion${assertions.length === 1 ? '' : 's'} skipped. Set expectedStatus:"blocked" if the block is intentional; otherwise fix the scenario so the action runs.${paramErrorBlurb}${invariantBlurb}`
                : `${failedAssertionCount}/${evaluatedAssertionCount} assertion${evaluatedAssertionCount === 1 ? '' : 's'} did not hold: ${failedAssertionDetail(assertions)}${invariantBlurb}`
      }`;

  return {
    surfaceId: surface.id,
    actionId: action.id,
    actionName: action.name,
    scenarioId: scenario.id,
    scenarioName: scenario.name,
    personaId: persona ? String(persona.id) : null,
    personaName: persona?.name ?? null,
    pass,
    actualStatus,
    expectedStatus,
    statusMatches,
    assertions,
    steps: stepResults,
    transitionCheck,
    parameterErrors: result.parameterErrors,
    invariantViolations: result.invariantViolations,
    summary,
    evaluatedRules: result.evaluatedRules,
    ...(result.outcome?.outcomeId !== undefined ? { outcomeId: String(result.outcome.outcomeId) } : {})
  };
};

/**
 * Walk the feature, optionally filtered to one surface or one action,
 * and execute every scenario through the deterministic simulator. Reports
 * pass/fail per scenario so scenarios become executable specs (the report's
 * "scenarios are decorative" complaint).
 */
/**
 * Runs kept by what they were asked: a feature's scenarios replayed with the
 * same model, project and filters answer the same, and one reading of a
 * feature (its gaps, its verdict, its scenarios) asked for them three times,
 * each a full replay holding every project invariant at every step.
 */
const runs = new Map<string, RunScenariosOutput>();
const KEPT_RUNS = 16;

const digest = (value: unknown): string =>
  createHash('sha1').update(JSON.stringify(value)).digest('hex');

/** A model as the key tells it: whole, or by a digest read once (stableModels). */
type ModelTeller = (model: object) => unknown;

const runKey = (input: RunScenariosInput, told: ModelTeller = (model) => model): string =>
  digest([
    told(input.feature),
    input.surfaceId ?? null,
    input.actionId ?? null,
    input.projectFeatures ? input.projectFeatures.map(told) : null,
    input.projectInvariants ? told(input.projectInvariants) : null,
    input.language ?? null,
    input.exercisingActionIds ? [...input.exercisingActionIds] : null,
    input.limit ?? null
  ]);

export type RunScenariosOptions = {
  /**
   * The caller hands the same feature objects and the same lists of project
   * invariants to every run of this runner, and changes none while the runner
   * lives (one comparison of a project before and after a change). Each is
   * then read once to tell it from another: telling a run from the others
   * read the whole project again at every feature, half the time of a
   * comparison on a large project.
   */
  readonly stableModels?: boolean;
};

export const runScenariosUseCase = (options: RunScenariosOptions = {}) => {
  const digests = new WeakMap<object, string>();
  const byDigest: ModelTeller = (model) => {
    let known = digests.get(model);
    if (known === undefined) {
      known = digest(model);
      digests.set(model, known);
    }
    return known;
  };
  return (input: RunScenariosInput): RunScenariosOutput => {
    const key = options.stableModels ? runKey(input, byDigest) : runKey(input);
    const known = runs.get(key);
    if (known) return known;
    const output = runAll(input);
    runs.set(key, output);
    if (runs.size > KEPT_RUNS) runs.delete(runs.keys().next().value!);
    return output;
  };
};

const runAll = (input: RunScenariosInput): RunScenariosOutput => {
  {
    const results: ScenarioRunResult[] = [];
    const exercising = input.exercisingActionIds;
    const limit = input.limit ?? Number.POSITIVE_INFINITY;
    let truncated = false;
    let seedOtherFeatures: StartingSeed | undefined;
    for (const surface of input.feature.surfaces) {
      if (input.surfaceId && surface.id !== input.surfaceId) continue;
      for (const action of surface.actions) {
        if (input.actionId && action.id !== input.actionId) continue;
        const scenarios = action.scenarios ?? [];
        for (const scenario of scenarios) {
          if (exercising && !scenarioExercises(exercising, action, scenario)) continue;
          if (results.length >= limit) {
            truncated = true;
            continue;
          }
          try {
            seedOtherFeatures ??= otherFeaturesSeed(
              input.feature,
              (input.projectInvariants ?? []).length > 0 ? input.projectFeatures : undefined
            );
            results.push(
              runOne(
                surface,
                action,
                scenario,
                input.feature,
                input.projectFeatures,
                seedOtherFeatures,
                input.language,
                input.projectInvariants ?? []
              )
            );
          } catch (e) {
            // A scenario whose references no longer resolve (a step's action
            // or surface removed, a persona gone: legacy data written before
            // the write gate covered it) is a FAILING scenario, not a crash.
            // Throwing here used to abort the whole feature's run, take down
            // `verify` for the entire project, and (via the post-write impact
            // check) make landed writes report "Write failed".
            results.push({
              surfaceId: surface.id,
              actionId: action.id,
              actionName: action.name,
              scenarioId: scenario.id,
              scenarioName: scenario.name,
              personaId: scenario.personaId ? String(scenario.personaId) : null,
              personaName: null,
              pass: false,
              actualStatus: 'blocked',
              expectedStatus: scenario.expectedStatus ?? null,
              statusMatches: false,
              assertions: [],
              steps: [],
              transitionCheck: null,
              parameterErrors: [],
              invariantViolations: [],
              summary:
                input.language === 'fr'
                  ? `échec. le scénario n'a pas pu s'exécuter${NBSP}: ${(e as Error).message}`
                  : `fail. scenario could not run: ${(e as Error).message}`
            });
          }
        }
      }
    }
    const passed = results.filter((r) => r.pass).length;
    return {
      featureId: String(input.feature.id),
      featureName: input.feature.name,
      total: results.length,
      passed,
      failed: results.length - passed,
      results,
      ...(truncated ? { truncated: true } : {})
    };
  };
};
