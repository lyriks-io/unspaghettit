/**
 * The public surface of the source-provenance feature: what other features may import from it.
 * Another feature imports `$features/source-provenance`, never a file inside this folder.
 */
export { deriveIndexKey, normalizeRepoPath } from './domain/CodeAdoption';
export type { AdoptionSourceMeta } from './domain/CodeAdoption';
export type { SourceSpan } from './domain/Provenance';
