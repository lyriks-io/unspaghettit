/**
 * The presentation entry of the source-provenance feature: its Svelte components, stores and
 * the browser-side helpers other features use. Kept apart from `$features/source-provenance`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { default as ProjectSourcesPanel } from './presentation/components/ProjectSourcesPanel.svelte';
export { default as SourceViewer } from './presentation/components/SourceViewer.svelte';
export { projectSourcesStore } from './presentation/stores/projectSourcesStore.svelte';
export { provenanceStore } from './presentation/stores/provenanceStore.svelte';
