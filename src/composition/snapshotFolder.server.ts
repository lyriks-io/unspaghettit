import type { FileNaming } from '$shared/infrastructure/persistence/snapshotLayout';
import {
  JsonFileTagPaletteRepository,
  JsonFolderDomainRepository,
  JsonFolderFeatureRepository,
  JsonFolderImplementationStatusRepository,
  JsonFolderProjectRepository,
  JsonFolderProjectSourceRepository,
  JsonFolderProvenanceRepository
} from './node.server';

/**
 * The file-system repositories of one snapshot folder, as the MCP server and the
 * SvelteKit server both open it. The constructors only remember the folder and the
 * naming rule (no read, no write), so opening one the caller does not use costs
 * nothing. Features and projects follow the folder's file naming rule.
 */
export const openSnapshotFolder = (
  directory: string,
  options: { readonly fileNaming?: FileNaming } = {}
) => ({
  repo: new JsonFolderFeatureRepository(directory, options),
  statusRepo: new JsonFolderImplementationStatusRepository(directory),
  provenanceRepo: new JsonFolderProvenanceRepository(directory),
  sourceRepo: new JsonFolderProjectSourceRepository(directory),
  projectRepo: new JsonFolderProjectRepository(directory, options),
  domainRepo: new JsonFolderDomainRepository(directory),
  tagPaletteRepo: new JsonFileTagPaletteRepository(directory)
});

export type SnapshotFolder = ReturnType<typeof openSnapshotFolder>;
