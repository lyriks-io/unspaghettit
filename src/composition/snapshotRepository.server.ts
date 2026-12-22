import { migrateEmbeddedSourceDocsAndLog, withProjectLibrary } from './node.server';
import { openSnapshotFolder, type SnapshotFolder } from './snapshotFolder.server';
import { discoverSnapshotDirectory } from '$shared/infrastructure/persistence/snapshotDiscovery';
import type { FeatureRepository } from '$features/behavior-model';
import {
  fileNamingFromEnv,
  migrateFlatLayoutAndLog
} from '$shared/infrastructure/persistence/snapshotLayout';

type SnapshotRepository = SnapshotFolder & {
  readonly featureRepo: FeatureRepository;
  readonly directory: string;
};

let cached: SnapshotRepository | null = null;

/**
 * `repo` is the raw on-disk feature store; `featureRepo` is the same store seen
 * THROUGH the owning project's canonical library, so a feature that references
 * project-scoped entities/resources/personas arrives with them resolved (and
 * saves strip them back to refs). Behavior reads and writes should use
 * `featureRepo`; the raw `repo` is for import/export paths that deliberately
 * want the stored shape byte-for-byte.
 */
export const getSnapshotRepository = (): SnapshotRepository => {
  if (cached) return cached;
  const override = process.env.UNSPA_SNAPSHOTS;
  const { directory } = discoverSnapshotDirectory({ override });
  migrateFlatLayoutAndLog(directory, 'unspa-sveltekit');
  migrateEmbeddedSourceDocsAndLog(directory, 'unspa-sveltekit');
  // Same naming rule as the MCP server, so both write the same file names.
  const folder = openSnapshotFolder(directory, { fileNaming: fileNamingFromEnv(process.env) });
  cached = {
    ...folder,
    featureRepo: withProjectLibrary(folder.repo, folder.projectRepo),
    directory
  };
  return cached;
};
