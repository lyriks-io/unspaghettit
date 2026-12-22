/**
 * The presentation entry of the verification feature: its Svelte components, stores and
 * the browser-side helpers other code uses. Kept apart from `$features/verification`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { default as VerifyPanel } from './presentation/components/VerifyPanel.svelte';
export { verificationStore } from './presentation/stores/verificationStore.svelte';
