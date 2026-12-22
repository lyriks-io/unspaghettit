/**
 * The public surface of the behavior-model feature: what other features may import from it.
 * Another feature imports `$features/behavior-model`, never a file inside this folder.
 */
export type { FeatureRepository, FeatureSummary } from './application/ports/FeatureRepository';
export { listAllFeatures, loadFeaturesByIds } from './application/services/bulkRead';
export type { FeatureCardModel } from './application/use-cases/ListFeaturesWithMaturity';
export type { CriterionStatus } from './domain/entities/AcceptanceCriterion';
export {
  callableParameterNames,
  CALLER_CHANNEL_PARAM,
  committedActions,
  effectiveActor,
  isEvolution,
  isOffered,
  offeredChannels,
  withExposures,
  withheldOn
} from './domain/entities/Action';
export type {
  Action,
  ActionActor,
  ActionRole,
  Evolution,
  ExposureSummary
} from './domain/entities/Action';
export type { ActionOutcome, ActionOutcomeKind } from './domain/entities/ActionOutcome';
export type { Constant } from './domain/entities/Constant';
export type { Disabled } from './domain/entities/Disabled';
export type { Entity, EntityField } from './domain/entities/Entity';
export type { EventDefinition, EventDelivery } from './domain/entities/EventDefinition';
export type { Feature } from './domain/entities/Feature';
export type { Invariant } from './domain/entities/Invariant';
export type { Parameter } from './domain/entities/Parameter';
export type { Persona, PersonaStateOverride } from './domain/entities/Persona';
export type { ReachabilityGoalKind } from './domain/entities/ReachabilityGoal';
export type { Resource } from './domain/entities/Resource';
export type { Rule } from './domain/entities/Rule';
export type { Scenario, ScenarioAssertion } from './domain/entities/Scenario';
export type { StateDefinition } from './domain/entities/StateDefinition';
export { ALL_SURFACE_TYPES, surfaceTypeLabel } from './domain/entities/Surface';
export type { Surface, SurfaceType } from './domain/entities/Surface';
export type { Transition } from './domain/entities/Transition';
export type { ValueSet } from './domain/entities/ValueSet';
export { rollupActions } from './domain/services/ActionRollup';
export type {
  ActionCatalogEntry,
  ActionConcept,
  ActionStats
} from './domain/services/ActionRollup';
export { buildBehaviorGraph } from './domain/services/BehaviorGraphModel';
export {
  actionEmittedEvents,
  actionStateReads,
  actionStateWrites
} from './domain/services/BehaviorSemantics';
export { criterionStandings } from './domain/services/CriterionStanding';
export { analyzeActionDecisions } from './domain/services/DecisionAnalysis';
export { collectDerivedDefs, recomputeDerived } from './domain/services/DerivedState';
export type { DerivedDef } from './domain/services/DerivedState';
export { disabledIndexKeys, operativeFeature } from './domain/services/DisabledElements';
export { applyEffect, initialApplication } from './domain/services/EffectApplier';
export type { AppliedEffectRecord, EffectApplication } from './domain/services/EffectApplier';
export { getEffectiveEntities } from './domain/services/EffectiveEntities';
export { effectiveEnumValues } from './domain/services/EnumValues';
export { buildEventCatalog } from './domain/services/EventCatalog';
export { elementVersionOf, stable } from './domain/services/FeatureElementVersions';
export {
  addSurface,
  clearActionEvolution,
  dismissActionEvolution,
  moveParameterBy,
  moveStateDefinitionBy,
  updateAction,
  updateEntity,
  updateInvariantOnCapability,
  updateInvariantOnSurface,
  updateRuleOnCapability,
  updateRuleOnSurface,
  updateStateDefinition
} from './domain/services/FeatureTransforms';
export { checkInvariants } from './domain/services/InvariantChecker';
export type { InvariantViolation } from './domain/services/InvariantChecker';
export { applyParameterBindings } from './domain/services/ParameterBindings';
export { fillDefaults, validateParameters } from './domain/services/ParameterValidator';
export type { ParameterError, ParameterValues } from './domain/services/ParameterValidator';
export { applyPersonaToParameters, applyPersonaToSnapshot } from './domain/services/PersonaApplier';
export { evaluateCondition } from './domain/services/RuleEvaluator';
export {
  applyScenarioToParameters,
  applyScenarioToSnapshot
} from './domain/services/ScenarioApplier';
export { countStatePathReferences, totalReferences } from './domain/services/StatePathReferences';
export type { StatePathReferences } from './domain/services/StatePathReferences';
export { stateRenameTargets } from './domain/services/StateRenames';
export {
  buildInitialSnapshot,
  mergeSnapshotWithDefaults,
  otherFeatureSeeder,
  seedOtherFeatureDefaults,
  startingDeclarations
} from './domain/services/StateSnapshot';
export { buildTransitionCatalog } from './domain/services/TransitionCatalog';
export { statesReadBy } from './domain/services/conditionReads';
export { decidedBy, guardReads, stateWritesOf, writeMoves } from './domain/services/stateWrites';
export { resolveDevContext } from './domain/value-objects/DevContext';
export type { DevContext } from './domain/value-objects/DevContext';
export { ALL_EFFECT_TYPES, effectTypeLabel } from './domain/value-objects/Effect';
export type { Effect } from './domain/value-objects/Effect';
export { asEventName } from './domain/value-objects/EventName';
export type { EventName } from './domain/value-objects/EventName';
export {
  deepEqualValue,
  evaluateExpression,
  isExpression
} from './domain/value-objects/Expression';
export type { Expression } from './domain/value-objects/Expression';
export { ALL_OPERATORS, operatorLabel } from './domain/value-objects/Operator';
export type { Operator } from './domain/value-objects/Operator';
export { parameterTypeToStateType } from './domain/value-objects/ParameterType';
export type { ParameterType } from './domain/value-objects/ParameterType';
export type { ParameterValidation } from './domain/value-objects/ParameterValidation';
export { ALL_RULE_CATEGORIES, ruleCategoryLabel } from './domain/value-objects/RuleCategory';
export type { RuleCategory } from './domain/value-objects/RuleCategory';
export {
  flattenLeafConditions,
  isCompositeCondition,
  isParamLeft,
  isQuantifierCondition
} from './domain/value-objects/RuleCondition';
export type {
  LeafRuleCondition,
  LeftOperand,
  RuleCondition
} from './domain/value-objects/RuleCondition';
export { advanceClock } from './domain/value-objects/SimulationClock';
export {
  asStatePath,
  isStatePath,
  normalizeSnapshot,
  readPath,
  writePath
} from './domain/value-objects/StatePath';
export type { StatePath, StateSnapshot } from './domain/value-objects/StatePath';
export type { StateType, StateValue } from './domain/value-objects/StateValue';
export { humanizeStatePath, statePathFromName } from './domain/value-objects/humanize';
export {
  asAcceptanceCriterionId,
  asActionId,
  asConstantId,
  asDependencyId,
  asEffectId,
  asEntityFieldId,
  asEntityId,
  asEventDefinitionId,
  asExposureId,
  asFeatureId,
  asInvariantId,
  asOutcomeId,
  asParameterId,
  asPersonaId,
  asReachabilityGoalId,
  asResourceId,
  asRuleId,
  asScenarioId,
  asStateDefinitionId,
  asSurfaceId,
  asTransitionId,
  asValueSetId
} from './domain/value-objects/ids';
export type {
  ActionId,
  EffectId,
  EntityFieldId,
  EntityId,
  EventDefinitionId,
  FeatureId,
  InvariantId,
  OutcomeId,
  ParameterId,
  PersonaId,
  ResourceId,
  RuleId,
  ScenarioId,
  StateDefinitionId,
  SurfaceId,
  TransitionId,
  ValueSetId
} from './domain/value-objects/ids';
export { toSlug } from './domain/value-objects/slug';
