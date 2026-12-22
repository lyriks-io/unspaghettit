import type { FeatureSummary } from '$features/behavior-model';

export type ListFeaturesOutput = readonly FeatureSummary[];

export const listFeaturesTool = (
  summaries: readonly FeatureSummary[]
): ListFeaturesOutput => summaries;
