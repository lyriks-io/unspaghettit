/**
 * The presentation entry of the app-shell feature: its Svelte components, stores and
 * the browser-side helpers other features use. Kept apart from `$features/app-shell`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { bootstrapDashboard } from './presentation/bootstrapDashboard';
export { default as AppHeader } from './presentation/components/AppHeader.svelte';
export { default as AppVersion } from './presentation/components/AppVersion.svelte';
export {
  copyPersistentNavigationParams,
  withPersistentNavigationParams
} from './presentation/navigationContext';
export { pageTitle } from './presentation/pageTitle';
export { isBuilderRoute } from './presentation/routeContext';
