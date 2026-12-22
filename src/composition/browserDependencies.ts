import { behaviorModelDependencies } from '$features/behavior-model/composition';
import { builderDependencies } from '$features/builder-mode/composition';
import { globalSearchDependencies } from '$features/global-search/composition';
import { implementationQueueDependencies } from '$features/implementation-queue/composition';
import { projectsDependencies } from '$features/projects/composition';
import { tagPaletteDependencies } from '$features/tag-palette/composition';
import { getBrowserContainer } from './browserContainer';

/**
 * Hands the dashboard's container to the features' presentation: each feature
 * declares the slice it needs as a dependency slot, and the root layout calls this
 * once. The container satisfies every slice, which the compiler checks here.
 */
export const provideBrowserDependencies = (): void => {
  behaviorModelDependencies.fill(getBrowserContainer);
  builderDependencies.fill(getBrowserContainer);
  globalSearchDependencies.fill(getBrowserContainer);
  implementationQueueDependencies.fill(getBrowserContainer);
  projectsDependencies.fill(getBrowserContainer);
  tagPaletteDependencies.fill(getBrowserContainer);
};
