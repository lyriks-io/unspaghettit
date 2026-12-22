/**
 * The presentation entry of the implementation-status feature: its Svelte components, stores and
 * the browser-side helpers other features use. Kept apart from `$features/implementation-status`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { default as ImplementationStatusPanel } from './presentation/components/ImplementationStatusPanel.svelte';
export { implementationStatusStore } from './presentation/stores/implementationStatusStore.svelte';
