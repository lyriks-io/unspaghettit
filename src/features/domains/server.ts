/**
 * The server entry of the domains feature: the adapters the Node runtimes wire (the CLI,
 * the MCP server, the SvelteKit server), some of which need Node. Only the composition
 * root (src/composition/node.server.ts) imports `$features/domains/server`.
 */
export { JsonFolderDomainRepository } from './infrastructure/persistence/JsonFolderDomainRepository';
