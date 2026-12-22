/**
 * The server entry of the update-check feature: the adapters the Node runtimes wire (the CLI,
 * the MCP server, the SvelteKit server), some of which need Node. Only the composition
 * root (src/composition/node.server.ts) imports `$features/update-check/server`.
 */
export {
  formatUpdateNotice,
  PACKAGE_NAME,
  readCachedUpdateStatus,
  resolveUpdateStatus
} from './infrastructure/updateCheck';
