/**
 * The presentation entry of the tutorial feature: its Svelte components, stores and
 * the browser-side helpers other features use. Kept apart from `$features/tutorial`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { firstFeatureTour } from './composition';
export { onboardingStore } from './presentation/stores/onboardingStore.svelte';
export { tourStore } from './presentation/stores/tourStore.svelte';
