import type { FeatureRepository } from '$features/behavior-model';
import type { DomainRepository } from '$features/domains';
import type { ProjectRepository } from '$features/projects';
import { createDependencySlot } from '$shared/presentation/composition/dependencySlot';

/** The repositories the in-browser fallback index reads: the composition root provides them. */
export type GlobalSearchDependencies = {
  readonly repository: FeatureRepository;
  readonly projectRepository: ProjectRepository;
  readonly domainRepository: DomainRepository;
};

export const globalSearchDependencies = createDependencySlot<GlobalSearchDependencies>();
