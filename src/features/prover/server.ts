/**
 * The server entry of the prover feature: the adapters the Node runtimes wire (the CLI,
 * the MCP server, the SvelteKit server), some of which need Node. Only the composition
 * root (src/composition/node.server.ts) imports `$features/prover/server`.
 */
export { composeProjectChange } from './application/composeProjectChange';
export { activeProver, loadedProver, proverLoad } from './loadProver';
export type { ProverLoad } from './loadProver';
