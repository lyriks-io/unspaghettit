/**
 * Test fixtures of the behavior-model feature that other features' tests use:
 * adapters and seeded models no production code of another feature needs.
 * Only test files import `$features/behavior-model/testing`; production code goes
 * through `$features/behavior-model`.
 */
export { exportFeatureToJson } from './infrastructure/io/FeatureJson';
export { InMemoryFeatureRepository } from './infrastructure/persistence/InMemoryFeatureRepository';
export { storefrontFeature } from './infrastructure/seed/seedStorefront';
