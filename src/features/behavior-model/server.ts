/**
 * The server entry of the behavior-model feature: the adapters the Node runtimes wire (the CLI,
 * the MCP server, the SvelteKit server), some of which need Node. Only the composition
 * root (src/composition/node.server.ts) imports `$features/behavior-model/server`.
 */
export { HostStateDeletionCommand } from './infrastructure/persistence/HostStateDeletionCommand';
export { JsonFolderFeatureRepository } from './infrastructure/persistence/JsonFolderFeatureRepository';
export { operativeRepository } from './infrastructure/persistence/OperativeFeatureRepository';
export { seedFeatures } from './infrastructure/seed/seedFeatures';
