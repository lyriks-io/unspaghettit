/**
 * The public surface of the verification feature: what other features may import from it.
 * Another feature imports `$features/verification`, never a file inside this folder.
 */
export { verifyFeaturesUseCase } from './application/use-cases/VerifyFeatures';
export type { VerificationThresholds } from './domain/VerificationThresholds';
export type { VerdictCheck, VerdictTrace } from './domain/VerificationVerdict';
export { scenarioVerdict } from './domain/aggregateVerdict';
