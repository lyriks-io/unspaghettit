/**
 * The presentation entry of the global-search feature: its Svelte components, stores and
 * the browser-side helpers other features use. Kept apart from `$features/global-search`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { default as GlobalSearch } from './presentation/components/GlobalSearch.svelte';
