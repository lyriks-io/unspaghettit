/**
 * What a scenario run reports: one result per scenario, its assertions and its
 * steps, and the summary of a feature's run. Plain data the verification
 * verdict and the proof port read, so it lives in the domain; the runner
 * (application/use-cases/RunScenarios) produces it and re-exports it.
 */
import type {
  ActionId,
  InvariantViolation,
  ParameterError,
  ScenarioAssertion,
  ScenarioId,
  StateValue,
  SurfaceId
} from '$features/behavior-model';
import type { EvaluatedRuleRecord } from './SimulationResult';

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
