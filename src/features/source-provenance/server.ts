/**
 * The server entry of the source-provenance feature: the adapters the Node runtimes wire (the CLI,
 * the MCP server, the SvelteKit server), some of which need Node. Only the composition
 * root (src/composition/node.server.ts) imports `$features/source-provenance/server`.
 */
export { InMemoryProjectSourceRepository } from './infrastructure/persistence/InMemoryProjectSourceRepository';
export { InMemoryProvenanceRepository } from './infrastructure/persistence/InMemoryProvenanceRepository';
export { JsonFolderProjectSourceRepository } from './infrastructure/persistence/JsonFolderProjectSourceRepository';
export { JsonFolderProvenanceRepository } from './infrastructure/persistence/JsonFolderProvenanceRepository';
export { migrateEmbeddedSourceDocsAndLog } from './infrastructure/persistence/migrateEmbeddedSourceDocs';
