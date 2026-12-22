/**
 * The presentation entry of the tag-palette feature: its Svelte components, stores and
 * the browser-side helpers other features use. Kept apart from `$features/tag-palette`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { default as ManageTagsDialog } from './presentation/components/ManageTagsDialog.svelte';
export { default as TagDotStrip } from './presentation/components/TagDotStrip.svelte';
export { default as TagFilterSelect } from './presentation/components/TagFilterSelect.svelte';
export type { TagFilterValue } from './presentation/components/TagFilterSelect.svelte';
export { tagPaletteStore } from './presentation/stores/tagPaletteStore.svelte';
