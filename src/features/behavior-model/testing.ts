/**
 * Test fixtures of the behavior-model feature that other features' tests use:
 * adapters and seeded models no production code of another feature needs.
 * Only test files import `$features/behavior-model/testing`; production code goes
 * through `$features/behavior-model`.
 */
export { ADRIEN, VALIDATION, validationFeature } from './domain/services/DisabledElements.fixture';
export { exportFeatureToJson } from './domain/services/FeatureJson';
export { InMemoryFeatureRepository } from './infrastructure/persistence/InMemoryFeatureRepository';
export { JsonFolderFeatureRepository } from './infrastructure/persistence/JsonFolderFeatureRepository';
export { storefrontFeature } from './infrastructure/seed/seedStorefront';
