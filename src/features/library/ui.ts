/**
 * The presentation entry of the library feature: its Svelte components, stores and
 * the browser-side helpers other features use. Kept apart from `$features/library`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { default as LibraryDialog } from './presentation/components/LibraryDialog.svelte';
