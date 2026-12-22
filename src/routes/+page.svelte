<script lang="ts">
  import { page } from '$app/state';
  import { pageTitle } from '$features/app-shell/ui';
  import { ProjectsIndex } from '$features/projects/ui';
</script>

<svelte:head>
  <title>{pageTitle(page.url, 'Projects')}</title>
</svelte:head>

<ProjectsIndex />
