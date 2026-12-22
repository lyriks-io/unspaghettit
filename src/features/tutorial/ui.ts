/**
 * The presentation entry of the tutorial feature: its Svelte components, stores and
 * the browser-side helpers other features use. Kept apart from `$features/tutorial`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { firstFeatureTour } from './composition';
export { default as Callout } from './presentation/components/Callout.svelte';
export { default as CodeBlock } from './presentation/components/CodeBlock.svelte';
export { default as GettingStartedBanner } from './presentation/components/GettingStartedBanner.svelte';
export { default as TourOverlay } from './presentation/components/TourOverlay.svelte';
export { default as TutorialSection } from './presentation/components/TutorialSection.svelte';
export { onboardingStore } from './presentation/stores/onboardingStore.svelte';
export { tourStore } from './presentation/stores/tourStore.svelte';
