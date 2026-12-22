/**
 * Test fixtures of the verification feature that other features' tests use:
 * adapters and seeded models no production code of another feature needs.
 * Only test files import `$features/verification/testing`; production code goes
 * through `$features/verification`.
 */
export { staticBehavioralIndexReader } from './infrastructure/persistence/StaticBehavioralIndexReader';
