/**
 * The presentation entry of the behavior-model feature: its Svelte components, stores and
 * the browser-side helpers other features use. Kept apart from `$features/behavior-model`
 * so server code (the MCP server, the CLI) never loads Svelte or SvelteKit modules.
 */
export { default as BehaviorGraph } from './presentation/components/BehaviorGraph.svelte';
export { default as FeatureCard } from './presentation/components/FeatureCard.svelte';
export { default as FeatureEditor } from './presentation/components/FeatureEditor.svelte';
export { default as NewFeatureForm } from './presentation/components/NewFeatureForm.svelte';
export { default as StatesOverview } from './presentation/components/StatesOverview.svelte';
export { default as SurfaceRulesOverview } from './presentation/components/SurfaceRulesOverview.svelte';
export { setFeatureQueueContext } from './presentation/context/featureQueueContext';
export { runLoadSamplesFlow } from './presentation/loadSamplesFlow';
export { formatSampleSummary } from './presentation/loadSamplesMessage';
export { editorStore } from './presentation/stores/editorStore.svelte';
export type { InsightTab } from './presentation/stores/editorStore.svelte';
export { featureStore } from './presentation/stores/featureStore.svelte';
export { featuresStore } from './presentation/stores/featuresStore.svelte';
export { newSurface } from './presentation/view-models/factories';
