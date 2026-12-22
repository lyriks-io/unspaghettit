import {
  type Feature,
  countStatePathReferences,
  totalReferences,
  type StatePathReferences,
  type StatePath
} from '$features/behavior-model';

export type FindStateReferencesOutput = StatePathReferences & {
  readonly total: number;
};

export const findStateReferencesTool = (
  feature: Feature,
  path: StatePath
): FindStateReferencesOutput => {
  const refs = countStatePathReferences(feature, path);
  return { ...refs, total: totalReferences(refs) };
};
