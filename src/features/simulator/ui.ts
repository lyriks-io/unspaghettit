/**
 * The presentation entry of the simulator feature: its Svelte components, stores and
 * the browser-side helpers other features use. Kept apart from `$features/simulator`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { default as SidePanel } from './presentation/components/SidePanel.svelte';
