/**
 * The public surface of the implementation-status feature: what other features may import from it.
 * Another feature imports `$features/implementation-status`, never a file inside this folder.
 */
export type { ImplementationStatusRepository } from './application/ports/ImplementationStatusRepository';
export { computeImplementationBreakdown } from './domain/ImplementationBreakdown';
export { ALL_ENTITY_TYPES } from './domain/ImplementationStatus';
export type {
  EntityType,
  ExpectedEntity,
  FoundEntity,
  ImplementationStatus
} from './domain/ImplementationStatus';
