import {
  JsonFolderFeatureRepository,
  JsonFolderImplementationStatusRepository,
  JsonFolderProvenanceRepository,
  JsonFolderProjectSourceRepository,
  migrateEmbeddedSourceDocsAndLog,
  JsonFolderProjectRepository,
  JsonFolderDomainRepository,
  JsonFileTagPaletteRepository,
  withProjectLibrary
} from '$composition/node.server';
import { discoverSnapshotDirectory } from '$shared/infrastructure/persistence/snapshotDiscovery';
import type { FeatureRepository } from '$features/behavior-model';
import {
  fileNamingFromEnv,
  migrateFlatLayoutAndLog
} from '$shared/infrastructure/persistence/snapshotLayout';

let cached: {
  repo: JsonFolderFeatureRepository;
  featureRepo: FeatureRepository;
  statusRepo: JsonFolderImplementationStatusRepository;
  provenanceRepo: JsonFolderProvenanceRepository;
  sourceRepo: JsonFolderProjectSourceRepository;
  projectRepo: JsonFolderProjectRepository;
  domainRepo: JsonFolderDomainRepository;
  tagPaletteRepo: JsonFileTagPaletteRepository;
  directory: string;
} | null = null;

/**
 * `repo` is the raw on-disk feature store; `featureRepo` is the same store seen
 * THROUGH the owning project's canonical library, so a feature that references
 * project-scoped entities/resources/personas arrives with them resolved (and
 * saves strip them back to refs). Behavior reads and writes should use
 * `featureRepo`; the raw `repo` is for import/export paths that deliberately
 * want the stored shape byte-for-byte.
 */
export const getSnapshotRepository = (): {
  repo: JsonFolderFeatureRepository;
  featureRepo: FeatureRepository;
  statusRepo: JsonFolderImplementationStatusRepository;
  provenanceRepo: JsonFolderProvenanceRepository;
  sourceRepo: JsonFolderProjectSourceRepository;
  projectRepo: JsonFolderProjectRepository;
  domainRepo: JsonFolderDomainRepository;
  tagPaletteRepo: JsonFileTagPaletteRepository;
  directory: string;
} => {
  if (cached) return cached;
  const override = process.env.UNSPA_SNAPSHOTS;
  const { directory } = discoverSnapshotDirectory({ override });
  migrateFlatLayoutAndLog(directory, 'unspa-sveltekit');
  migrateEmbeddedSourceDocsAndLog(directory, 'unspa-sveltekit');
  // Same naming rule as the MCP server, so both write the same file names.
  const fileNaming = fileNamingFromEnv(process.env);
  const repo = new JsonFolderFeatureRepository(directory, { fileNaming });
  const statusRepo = new JsonFolderImplementationStatusRepository(directory);
  const provenanceRepo = new JsonFolderProvenanceRepository(directory);
  const sourceRepo = new JsonFolderProjectSourceRepository(directory);
  const projectRepo = new JsonFolderProjectRepository(directory, { fileNaming });
  const domainRepo = new JsonFolderDomainRepository(directory);
  const tagPaletteRepo = new JsonFileTagPaletteRepository(directory);
  cached = {
    repo,
    featureRepo: withProjectLibrary(repo, projectRepo),
    statusRepo,
    provenanceRepo,
    sourceRepo,
    projectRepo,
    domainRepo,
    tagPaletteRepo,
    directory
  };
  return cached;
};
