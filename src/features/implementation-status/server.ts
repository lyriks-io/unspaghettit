/**
 * The server entry of the implementation-status feature: the adapters the Node runtimes wire (the CLI,
 * the MCP server, the SvelteKit server), some of which need Node. Only the composition
 * root (src/composition/node.server.ts) imports `$features/implementation-status/server`.
 */
export { InMemoryImplementationStatusRepository } from './infrastructure/persistence/InMemoryImplementationStatusRepository';
export { JsonFolderImplementationStatusRepository } from './infrastructure/persistence/JsonFolderImplementationStatusRepository';
