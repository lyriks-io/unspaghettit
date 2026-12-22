/**
 * The presentation entry of the app-shell feature: its Svelte components, stores and
 * the browser-side helpers other features use. Kept apart from `$features/app-shell`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { default as AppVersion } from './presentation/components/AppVersion.svelte';
export { isEmbedded, isLyriksBrand } from './presentation/hostBrand';
export { copyPersistentNavigationParams } from './presentation/navigationContext';
