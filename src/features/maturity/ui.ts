/**
 * The presentation entry of the maturity feature: its Svelte components, stores and
 * the browser-side helpers other features use. Kept apart from `$features/maturity`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { default as MaturityPanel } from './presentation/components/MaturityPanel.svelte';
