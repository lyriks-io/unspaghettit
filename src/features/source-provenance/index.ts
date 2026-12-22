/**
 * The public surface of the source-provenance feature: what other features may import from it.
 * Another feature imports `$features/source-provenance`, never a file inside this folder.
 */
export type { ProjectSourceRepository } from './application/ports/ProjectSourceRepository';
export type { ProvenanceRepository } from './application/ports/ProvenanceRepository';
export {
  CANDIDATE_DISPOSITIONS,
  coverageForCandidates,
  disposeCandidate,
  rollUpCoverage,
  stageCandidate
} from './domain/Candidates';
export type { BehaviorCandidate } from './domain/Candidates';
export { buildAdoptionEntries, deriveIndexKey, normalizeRepoPath } from './domain/CodeAdoption';
export type { AdoptionSourceMeta } from './domain/CodeAdoption';
export {
  addConflict,
  openConflicts,
  resolveConflict,
  suggestConflictWinner
} from './domain/Conflicts';
export { enumerateFeatureElements } from './domain/FeatureElements';
export type { FeatureElement } from './domain/FeatureElements';
export {
  classifySource,
  createProjectSource,
  effectiveAuthority,
  SOURCE_ARTIFACTS,
  SOURCE_AUTHORITIES,
  toSourceMeta
} from './domain/ProjectSource';
export type { ProjectSource, SourceArtifact, SourceAuthority } from './domain/ProjectSource';
export {
  ELEMENT_TYPES,
  emptyProvenance,
  finalizeProvenance,
  linkSource,
  recordSpan,
  untracedElements
} from './domain/Provenance';
export type { SourceSpan } from './domain/Provenance';
