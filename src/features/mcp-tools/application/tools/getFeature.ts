import type { Feature } from '$features/behavior-model';

export type GetFeatureOutput = Feature;

export const getFeatureTool = (feature: Feature): GetFeatureOutput => feature;
