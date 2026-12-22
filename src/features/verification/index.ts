/**
 * The public surface of the verification feature: what other features may import from it.
 * Another feature imports `$features/verification`, never a file inside this folder.
 */
export type { BehavioralIndexReader } from './application/ports/BehavioralIndexReader';
export { loadDriftOwnership, verifyFeaturesUseCase } from './application/use-cases/VerifyFeatures';
export type { DriftOwnership } from './application/use-cases/VerifyFeatures';
export { mergeVerificationReports } from './domain/VerificationReport';
export type { VerificationReport } from './domain/VerificationReport';
export { strictThresholds } from './domain/VerificationThresholds';
export type { VerificationThresholds } from './domain/VerificationThresholds';
export type {
  CheckStatus,
  FeatureVerdict,
  VerdictCheck,
  VerdictTrace
} from './domain/VerificationVerdict';
export { scenarioVerdict } from './domain/aggregateVerdict';
export { detectDrift } from './domain/detectDrift';
