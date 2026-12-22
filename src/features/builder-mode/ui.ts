/**
 * The presentation entry of the builder-mode feature: its Svelte components, stores and
 * the browser-side helpers other features use. Kept apart from `$features/builder-mode`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { default as BuilderModeDashboard } from './presentation/components/BuilderModeDashboard.svelte';
export { builderModeStore } from './presentation/stores/builderModeStore.svelte';
