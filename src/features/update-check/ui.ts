/**
 * The presentation entry of the update-check feature: its Svelte components, stores and
 * the browser-side helpers other code uses. Kept apart from `$features/update-check`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { default as UpdateBanner } from './presentation/components/UpdateBanner.svelte';
