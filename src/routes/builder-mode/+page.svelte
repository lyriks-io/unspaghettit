<script lang="ts">
  import { page } from '$app/state';
  import { pageTitle } from '$features/app-shell/ui';
  import { BuilderModeDashboard } from '$features/builder-mode/ui';
</script>

<svelte:head>
  <title>{pageTitle(page.url, 'Builder Mode')}</title>
</svelte:head>

<BuilderModeDashboard />
