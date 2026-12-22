/**
 * The public surface of the maturity feature: what other features may import from it.
 * Another feature imports `$features/maturity`, never a file inside this folder.
 */
export { scoreFeatureUseCase } from './application/use-cases/ScoreFeature';
export { computeConfidence } from './domain/ConfidenceMatrix';
export type { ConfidenceMatrix } from './domain/ConfidenceMatrix';
export type {
  MaturityIssue,
  MaturityReport,
  MaturitySeverity,
  SurfacePanelTab
} from './domain/MaturityReport';
export { scoreFeature, scoreFeatureBreakdown, scoreSurface } from './domain/MaturityScorer';
export { computeFeatureMaturity } from './domain/computeFeatureMaturity';
export type { FeatureMaturity, MaturityBreakdownEntry } from './domain/computeFeatureMaturity';
