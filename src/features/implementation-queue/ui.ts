/**
 * The presentation entry of the implementation-queue feature: its Svelte components, stores and
 * the browser-side helpers other code uses. Kept apart from `$features/implementation-queue`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { default as FloatingQueueWidget } from './presentation/components/FloatingQueueWidget.svelte';
