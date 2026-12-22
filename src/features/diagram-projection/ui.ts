/**
 * The presentation entry of the diagram-projection feature: its Svelte components, stores and
 * the browser-side helpers other code uses. Kept apart from `$features/diagram-projection`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { default as ProjectionViewer } from './presentation/components/ProjectionViewer.svelte';
