/**
 * Test fixtures of the domains feature that tests outside it use: adapters and seeded
 * models no production code needs. Only test files import `$features/domains/testing`;
 * production code goes through `$features/domains`.
 */
export { exportDomainToJson } from './infrastructure/io/DomainJson';
