/**
 * Test fixtures of the projects feature that other features' tests use:
 * adapters and seeded models no production code of another feature needs.
 * Only test files import `$features/projects/testing`; production code goes
 * through `$features/projects`.
 */
export { exportProjectToJson } from './infrastructure/io/ProjectJson';
export { InMemoryProjectRepository } from './infrastructure/persistence/InMemoryProjectRepository';
