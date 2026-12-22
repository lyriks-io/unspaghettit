/**
 * The public surface of the implementation-status feature: what other features may import from it.
 * Another feature imports `$features/implementation-status`, never a file inside this folder.
 */
export type { ImplementationStatusRepository } from './application/ports/ImplementationStatusRepository';
export { getImplementationStatusUseCase } from './application/use-cases/GetImplementationStatus';
export { readStatusAgainstSpec } from './application/use-cases/ReadStatusAgainstSpec';
export { recordCriteriaEvidenceUseCase } from './application/use-cases/RecordCriteriaEvidence';
export type { CriterionEvidenceInput } from './application/use-cases/RecordCriteriaEvidence';
export {
  ActionNotFoundForReportError,
  FeatureNotFoundForReportError,
  reportImplementationStatusUseCase,
  SurfaceNotFoundForReportError
} from './application/use-cases/ReportImplementationStatus';
export type { ReportEntityInput } from './application/use-cases/ReportImplementationStatus';
export { buildSpanEvidenceMap, enrichLocation, sliceAround } from './domain/CodeEvidence';
export type { SpanEvidence } from './domain/CodeEvidence';
export { criteriaEvidenceReport, verifiedActionsOf } from './domain/CriteriaEvidence';
export { readStatusDisabled } from './domain/DisabledStatus';
export { computeImplementationBreakdown } from './domain/ImplementationBreakdown';
export { ALL_ENTITY_TYPES, readScenarioResults } from './domain/ImplementationStatus';
export type {
  AuditMeta,
  EntityType,
  ExpectedEntity,
  ExtraTag,
  FoundEntity,
  ImplementationStatus,
  TagLocation
} from './domain/ImplementationStatus';
