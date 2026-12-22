/**
 * The adapters the Node runtimes wire: the CLI, the MCP server and the SvelteKit
 * server read the snapshot folder, the cached update status and the proof module
 * through this module, never through a feature's infrastructure. The `.server`
 * suffix keeps it out of any browser bundle.
 */
export {
  HostStateDeletionCommand,
  JsonFolderFeatureRepository,
  operativeRepository,
  seedFeatures
} from '$features/behavior-model/server';
export { JsonFolderDomainRepository } from '$features/domains/server';
export {
  InMemoryImplementationStatusRepository,
  JsonFolderImplementationStatusRepository
} from '$features/implementation-status/server';
export {
  InMemoryProjectRepository,
  JsonFolderProjectRepository,
  withProjectLibrary
} from '$features/projects/server';
export {
  activeProver,
  composeProjectChange,
  loadedProver,
  proverLoad
} from '$features/prover/server';
export type { ProverLoad } from '$features/prover/server';
export {
  InMemoryProjectSourceRepository,
  InMemoryProvenanceRepository,
  JsonFolderProjectSourceRepository,
  JsonFolderProvenanceRepository,
  migrateEmbeddedSourceDocsAndLog
} from '$features/source-provenance/server';
export { JsonFileTagPaletteRepository } from '$features/tag-palette/server';
export {
  formatUpdateNotice,
  PACKAGE_NAME,
  readCachedUpdateStatus,
  resolveUpdateStatus
} from '$features/update-check/server';
export {
  fileBehavioralIndexReader,
  inlineBehavioralIndexReader,
  staticBehavioralIndexReader
} from '$features/verification/server';
