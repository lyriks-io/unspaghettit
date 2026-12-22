/**
 * Test fixtures of the prover feature that tests outside it use: adapters and seeded
 * models no production code needs. Only test files import `$features/prover/testing`;
 * production code goes through `$features/prover`.
 */
export type { ProverLoad } from './loadProver';
export { unavailableProver } from './unavailableProver';
