/**
 * The presentation entry of the lyriks-community feature: its Svelte components, stores and
 * the browser-side helpers other features use. Kept apart from `$features/lyriks-community`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { default as LyriksCommunitySplash } from './presentation/components/LyriksCommunitySplash.svelte';
export { isHosted } from './presentation/hostProduct';
export { communitySplashStore } from './presentation/stores/communitySplashStore.svelte';
