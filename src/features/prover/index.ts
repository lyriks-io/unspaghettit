/**
 * The types a proof module is written against: the port, the kernel, and the
 * parts of the model and of the verdict they carry. Types only: a module
 * receives the kernel at run time (ProverAttachment) and never imports the
 * engine.
 */
export type * from './ProverPort';
export type { ProverKernel } from './kernel';
export type {
  Action,
  ActionOutcome,
  Feature,
  Invariant,
  Parameter,
  Persona,
  PersonaStateOverride,
  Rule,
  Scenario,
  StateDefinition,
  Surface,
  ParameterValues,
  Effect,
  Expression,
  Operator,
  RuleCondition,
  StateSnapshot,
  StateType,
  StateValue
} from '$features/behavior-model';
export type { ScenarioRunResult, ExplorationReport } from '$features/simulator';
export type { VerdictCheck, VerdictTrace, VerificationThresholds } from '$features/verification';
export type { ReportLanguage } from '$shared/language';
