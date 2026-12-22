/**
 * The server entry of the verification feature: the adapters the Node runtimes wire (the CLI,
 * the MCP server, the SvelteKit server), some of which need Node. Only the composition
 * root (src/composition/node.server.ts) imports `$features/verification/server`.
 */
export { fileBehavioralIndexReader } from './infrastructure/persistence/FileBehavioralIndexReader';
export {
  inlineBehavioralIndexReader,
  staticBehavioralIndexReader
} from './infrastructure/persistence/StaticBehavioralIndexReader';
