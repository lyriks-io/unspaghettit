import type {
  deleteFeatureUseCase,
  getFeatureCardUseCase,
  getFeatureUseCase,
  listFeaturesUseCase
} from '$features/behavior-model';
import type { ImplementationStatusRepository } from '$features/implementation-status';
import type {
  dequeueQueueItemUseCase,
  enqueueQueueItemUseCase
} from '$features/implementation-queue';
import { createDependencySlot } from '$shared/presentation/composition/dependencySlot';
import type { addFeatureToProjectUseCase } from '../application/use-cases/AddFeatureToProject';
import type { createProjectUseCase } from '../application/use-cases/CreateProject';
import type { deleteProjectUseCase } from '../application/use-cases/DeleteProject';
import type { findProjectContainingFeatureUseCase } from '../application/use-cases/FindProjectContainingFeature';
import type { getProjectUseCase } from '../application/use-cases/GetProject';
import type { listProjectsUseCase } from '../application/use-cases/ListProjects';
import type { removeFeatureFromProjectUseCase } from '../application/use-cases/RemoveFeatureFromProject';
import type { saveProjectUseCase } from '../application/use-cases/SaveProject';

/** What the projects stores and panels need from the app: the composition root provides it. */
export type ProjectsDependencies = {
  readonly statusRepository: ImplementationStatusRepository;
  readonly useCases: {
    readonly addFeatureToProject: ReturnType<typeof addFeatureToProjectUseCase>;
    readonly createProject: ReturnType<typeof createProjectUseCase>;
    readonly deleteFeature: ReturnType<typeof deleteFeatureUseCase>;
    readonly deleteProject: ReturnType<typeof deleteProjectUseCase>;
    readonly dequeueQueueItem: ReturnType<typeof dequeueQueueItemUseCase>;
    readonly enqueueQueueItem: ReturnType<typeof enqueueQueueItemUseCase>;
    readonly findProjectContainingFeature: ReturnType<typeof findProjectContainingFeatureUseCase>;
    readonly getFeature: ReturnType<typeof getFeatureUseCase>;
    readonly getFeatureCard: ReturnType<typeof getFeatureCardUseCase>;
    readonly getProject: ReturnType<typeof getProjectUseCase>;
    readonly listFeatures: ReturnType<typeof listFeaturesUseCase>;
    readonly listProjects: ReturnType<typeof listProjectsUseCase>;
    readonly removeFeatureFromProject: ReturnType<typeof removeFeatureFromProjectUseCase>;
    readonly saveProject: ReturnType<typeof saveProjectUseCase>;
  };
};

export const projectsDependencies = createDependencySlot<ProjectsDependencies>();
