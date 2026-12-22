import type {
  FeatureRepository,
  getFeatureUseCase,
  mutateFeatureUseCase,
  saveFeatureUseCase
} from '$features/behavior-model';
import type { ImplementationStatusRepository } from '$features/implementation-status';
import type {
  dequeueQueueItemUseCase,
  enqueueQueueItemUseCase,
  listQueueUseCase,
  moveQueueItemUseCase,
  setQueueItemTargetUseCase
} from '$features/implementation-queue';
import type {
  getProjectUseCase,
  listProjectsUseCase,
  ProjectRepository,
  saveProjectUseCase
} from '$features/projects';
import { createDependencySlot } from '$shared/presentation/composition/dependencySlot';

/** The repositories and use cases the builder view works with: the composition root provides them. */
export type BuilderDependencies = {
  readonly repository: FeatureRepository;
  readonly projectRepository: ProjectRepository;
  readonly statusRepository: ImplementationStatusRepository;
  readonly useCases: {
    readonly dequeueQueueItem: ReturnType<typeof dequeueQueueItemUseCase>;
    readonly enqueueQueueItem: ReturnType<typeof enqueueQueueItemUseCase>;
    readonly getFeature: ReturnType<typeof getFeatureUseCase>;
    readonly getProject: ReturnType<typeof getProjectUseCase>;
    readonly listProjects: ReturnType<typeof listProjectsUseCase>;
    readonly listQueue: ReturnType<typeof listQueueUseCase>;
    readonly moveQueueItem: ReturnType<typeof moveQueueItemUseCase>;
    readonly mutateFeature: ReturnType<typeof mutateFeatureUseCase>;
    readonly saveFeature: ReturnType<typeof saveFeatureUseCase>;
    readonly saveProject: ReturnType<typeof saveProjectUseCase>;
    readonly setQueueItemTarget: ReturnType<typeof setQueueItemTargetUseCase>;
  };
};

export const builderDependencies = createDependencySlot<BuilderDependencies>();
