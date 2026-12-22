/**
 * The server entry of the tag-palette feature: the adapters the Node runtimes wire (the CLI,
 * the MCP server, the SvelteKit server), some of which need Node. Only the composition
 * root (src/composition/node.server.ts) imports `$features/tag-palette/server`.
 */
export { JsonFileTagPaletteRepository } from './infrastructure/persistence/JsonFileTagPaletteRepository';
