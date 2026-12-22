/**
 * The presentation entry of the behavior-digest feature: its Svelte components, stores and
 * the browser-side helpers other code uses. Kept apart from `$features/behavior-digest`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { default as DigestView } from './presentation/components/DigestView.svelte';
