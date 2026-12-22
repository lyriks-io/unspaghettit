/**
 * The public surface of the behavior-model feature: what other features may import from it.
 * Another feature imports `$features/behavior-model`, never a file inside this folder.
 */
export type { FeatureRepository, FeatureSummary } from './application/ports/FeatureRepository';
export type { StateDeletionCommand } from './application/ports/StateDeletionCommand';
export {
  assertStateDefinitionsPreserved,
  StateDeletionCommandRequiredError
} from './application/services/assertStateDefinitionsPreserved';
export { listAllFeatures, loadFeaturesByIds } from './application/services/bulkRead';
export { createFeatureUseCase } from './application/use-cases/CreateFeature';
export { deleteFeatureUseCase } from './application/use-cases/DeleteFeature';
export { DeleteStateDefinitionUseCase } from './application/use-cases/DeleteStateDefinition';
export { getFeatureUseCase } from './application/use-cases/GetFeature';
export { getFeatureCardUseCase } from './application/use-cases/GetFeatureCard';
export { listFeaturesUseCase } from './application/use-cases/ListFeatures';
export { listFeaturesWithMaturityUseCase } from './application/use-cases/ListFeaturesWithMaturity';
export type { FeatureCardModel } from './application/use-cases/ListFeaturesWithMaturity';
export { loadSamplesUseCase } from './application/use-cases/LoadSamples';
export {
  FeatureNotFoundError,
  FeatureValidationError,
  mutateFeatureUseCase
} from './application/use-cases/MutateFeature';
export { saveFeatureUseCase } from './application/use-cases/SaveFeature';
export { ALL_ACCEPTANCE_OUTCOMES } from './domain/entities/AcceptanceCriterion';
export type {
  AcceptanceCriterion,
  AcceptanceOutcome,
  CriterionRelation,
  CriterionStatus
} from './domain/entities/AcceptanceCriterion';
export {
  ALL_EVOLUTION_CATEGORIES,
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
  ActionExposure,
  ActionRole,
  Evolution,
  ExposureSummary
} from './domain/entities/Action';
export type { ActionOutcome, ActionOutcomeKind } from './domain/entities/ActionOutcome';
export type { Constant } from './domain/entities/Constant';
export type { Dependency } from './domain/entities/Dependency';
export type { Disabled } from './domain/entities/Disabled';
export type { Entity, EntityField } from './domain/entities/Entity';
export type {
  EventDefinition,
  EventDelivery,
  EventPayloadField
} from './domain/entities/EventDefinition';
export type { Feature } from './domain/entities/Feature';
export type { Invariant } from './domain/entities/Invariant';
export type { Parameter } from './domain/entities/Parameter';
export type { Persona, PersonaStateOverride } from './domain/entities/Persona';
export type { ReachabilityGoal, ReachabilityGoalKind } from './domain/entities/ReachabilityGoal';
export type { Resource } from './domain/entities/Resource';
export type { Rule } from './domain/entities/Rule';
export type { Scenario, ScenarioAssertion, ScenarioStep } from './domain/entities/Scenario';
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
export { criterionStandings, criterionStandingWarnings } from './domain/services/CriterionStanding';
export { analyzeActionDecisions, decisionDetail } from './domain/services/DecisionAnalysis';
export type { DecisionFindingKind } from './domain/services/DecisionAnalysis';
export { collectDerivedDefs, recomputeDerived } from './domain/services/DerivedState';
export type { DerivedDef } from './domain/services/DerivedState';
export {
  DISABLE_REFUSALS,
  disabledActionRefusal,
  disabledCounts,
  disabledElements,
  disabledIndexKeys,
  disableElement,
  disableInMemory,
  enableElement,
  operativeFeature,
  scenariosLeftOut
} from './domain/services/DisabledElements';
export type {
  DisableableKind,
  DisabledElement,
  LeftOutScenario
} from './domain/services/DisabledElements';
export { applyEffect, initialApplication } from './domain/services/EffectApplier';
export type { AppliedEffectRecord, EffectApplication } from './domain/services/EffectApplier';
export { getEffectiveEntities } from './domain/services/EffectiveEntities';
export { entityFieldPathWarnings } from './domain/services/EntityFieldPaths';
export { effectiveEnumValues } from './domain/services/EnumValues';
export { buildEventCatalog } from './domain/services/EventCatalog';
export {
  elementVersionOf,
  stable,
  stampElementVersions
} from './domain/services/FeatureElementVersions';
export { normalizeFeatureEmittedEvents } from './domain/services/FeatureEmittedEventsNormalizer';
export { normalizeFeatureExpressions } from './domain/services/FeatureExpressionNormalizer';
export { exportFeatureToJson, importFeatureFromJson } from './domain/services/FeatureJson';
export { normalizeFeatureRuleCategories } from './domain/services/FeatureRuleCategoryNormalizer';
export { normalizeFeatureSharedState } from './domain/services/FeatureSharedStateNormalizer';
export {
  addAcceptanceCriterion,
  addAction,
  addConstant,
  addDependency,
  addEffectToCapability,
  addEntity,
  addEntityField,
  addEvent,
  addExposureToAction,
  addFeatureInvariant,
  addInvariantToCapability,
  addInvariantToSurface,
  addOnBlockedEffectToCapability,
  addOutcomeToCapability,
  addParameter,
  addPersona,
  addReachabilityGoal,
  addResource,
  addRuleToCapability,
  addRuleToSurface,
  addScenarioToCapability,
  addStateDefinition,
  addSurface,
  addTransitionToCapability,
  addTransitionToSurface,
  addValueSet,
  clearActionEvolution,
  dismissActionEvolution,
  EntityNotFoundInFeatureError,
  moveActionBy,
  moveParameterBy,
  moveStateDefinitionBy,
  moveSurfaceBy,
  removeAcceptanceCriterion,
  removeAction,
  removeConstant,
  removeDependency,
  removeEffectFromCapability,
  removeEntity,
  removeEntityField,
  removeEvent,
  removeExposureFromAction,
  removeFeatureInvariant,
  removeInvariantFromCapability,
  removeInvariantFromSurface,
  removeOnBlockedEffectFromCapability,
  removeOutcomeFromCapability,
  removeParameter,
  removePersona,
  removeReachabilityGoal,
  removeResource,
  removeRuleFromCapability,
  removeRuleFromSurface,
  removeScenarioFromCapability,
  removeStateDefinition,
  removeSurface,
  removeTransitionFromCapability,
  removeTransitionFromSurface,
  removeValueSet,
  renameSurface,
  setSurfaceParent,
  surfaceParentBlockReason,
  updateAcceptanceCriterion,
  updateAction,
  updateConstant,
  updateDependency,
  updateEffectOnCapability,
  updateEntity,
  updateEntityField,
  updateEvent,
  updateExposureOnAction,
  updateFeatureInvariant,
  updateInvariantOnCapability,
  updateInvariantOnSurface,
  updateOnBlockedEffectOnCapability,
  updateParameter,
  updatePersona,
  updateReachabilityGoal,
  updateResource,
  updateRuleOnCapability,
  updateRuleOnSurface,
  updateScenarioOnCapability,
  updateStateDefinition,
  updateTransitionOnCapability,
  updateTransitionOnSurface,
  updateValueSet
} from './domain/services/FeatureTransforms';
export {
  introducedValidationErrors,
  validateFeature,
  validateReferenceIntegrity
} from './domain/services/FeatureValidator';
export { checkInvariants } from './domain/services/InvariantChecker';
export type { InvariantViolation } from './domain/services/InvariantChecker';
export { applyParameterBindings } from './domain/services/ParameterBindings';
export { fillDefaults, validateParameters } from './domain/services/ParameterValidator';
export type { ParameterError, ParameterValues } from './domain/services/ParameterValidator';
export { applyPersonaToParameters, applyPersonaToSnapshot } from './domain/services/PersonaApplier';
export { relatedElsewhereForPaths, statePathsOfChange } from './domain/services/RelatedElsewhere';
export { evaluateCondition } from './domain/services/RuleEvaluator';
export {
  applyScenarioToParameters,
  applyScenarioToSnapshot
} from './domain/services/ScenarioApplier';
export { detectStaleWrite, staleWriteMessage } from './domain/services/StaleWrite';
export { countStatePathReferences, totalReferences } from './domain/services/StatePathReferences';
export type { StatePathReferences } from './domain/services/StatePathReferences';
export { closestStateKeys, stateRenameTargets } from './domain/services/StateRenames';
export {
  buildInitialSnapshot,
  mergeSnapshotWithDefaults,
  otherFeatureSeeder,
  seedOtherFeatureDefaults,
  startingDeclarations
} from './domain/services/StateSnapshot';
export { coerceDefaultValue } from './domain/services/StateValueCoercion';
export { buildTransitionCatalog } from './domain/services/TransitionCatalog';
export { statesReadBy } from './domain/services/conditionReads';
export {
  actionContextOf,
  actionPhrase,
  conditionText,
  earsOfEffect,
  earsOfGoal,
  earsOfInvariant,
  earsOfRule,
  eventClause,
  expressionText,
  featureConstants,
  featureLanguage,
  featureProperNames,
  featureStatements,
  gwtOfScenario,
  properNamesIn,
  refusalCase,
  refusalLead,
  statesRead,
  words
} from './domain/services/requirementSentences';
export type { ActionContext, Constants } from './domain/services/requirementSentences';
export {
  decidedBy,
  guardReads,
  stateWritesOf,
  unmovedGuardWarnings,
  writeMoves
} from './domain/services/stateWrites';
export { validateElementShapes } from './domain/services/validation/elementShape';
export type { ValidationResult } from './domain/services/validation/shared';
export { resolveDevContext } from './domain/value-objects/DevContext';
export type { DevContext } from './domain/value-objects/DevContext';
export { ALL_EFFECT_TYPES, effectTypeLabel } from './domain/value-objects/Effect';
export type { Effect } from './domain/value-objects/Effect';
export { ALL_DATA_FIELD_TYPES } from './domain/value-objects/EntityFieldType';
export type { EntityFieldType } from './domain/value-objects/EntityFieldType';
export { asEventName } from './domain/value-objects/EventName';
export type { EventName } from './domain/value-objects/EventName';
export {
  deepEqualValue,
  evaluateExpression,
  isExpression,
  normalizeExpression
} from './domain/value-objects/Expression';
export type { Expression } from './domain/value-objects/Expression';
export { ALL_OPERATORS, operatorLabel } from './domain/value-objects/Operator';
export type { Operator } from './domain/value-objects/Operator';
export { parameterTypeToStateType } from './domain/value-objects/ParameterType';
export type { ParameterType } from './domain/value-objects/ParameterType';
export type { ParameterValidation } from './domain/value-objects/ParameterValidation';
export {
  ALL_ACCESS_MODES,
  ALL_AUTH_METHODS,
  ALL_RESOURCE_KINDS,
  ALL_RESOURCE_SCOPES,
  ALL_SENSITIVITIES
} from './domain/value-objects/Resource';
export type {
  AccessMode,
  AuthenticationMethod,
  ResourceKind,
  ResourceScope,
  ResourceSensitivity
} from './domain/value-objects/Resource';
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
export { advanceClock, CLOCK_NOW_PATH } from './domain/value-objects/SimulationClock';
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
  asDependencyOperationId,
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
