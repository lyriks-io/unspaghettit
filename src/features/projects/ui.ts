/**
 * The presentation entry of the projects feature: its Svelte components, stores and
 * the browser-side helpers other features use. Kept apart from `$features/projects`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { default as ProjectEditor } from './presentation/components/ProjectEditor.svelte';
export { default as ProjectsIndex } from './presentation/components/ProjectsIndex.svelte';
export { projectContextStore } from './presentation/stores/projectContextStore.svelte';
export { projectFeaturesStore } from './presentation/stores/projectFeaturesStore.svelte';
export { projectStore } from './presentation/stores/projectStore.svelte';
export { projectsStore } from './presentation/stores/projectsStore.svelte';
