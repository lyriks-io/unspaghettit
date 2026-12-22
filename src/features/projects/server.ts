/**
 * The server entry of the projects feature: the adapters the Node runtimes wire (the CLI,
 * the MCP server, the SvelteKit server), some of which need Node. Only the composition
 * root (src/composition/node.server.ts) imports `$features/projects/server`.
 */
export { InMemoryProjectRepository } from './infrastructure/persistence/InMemoryProjectRepository';
export { JsonFolderProjectRepository } from './infrastructure/persistence/JsonFolderProjectRepository';
export { withProjectLibrary } from './infrastructure/persistence/ProjectScopedFeatureRepository';
