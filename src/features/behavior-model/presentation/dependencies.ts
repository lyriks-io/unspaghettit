import { createDependencySlot } from '$shared/presentation/composition/dependencySlot';
import type { StateDeletionCommand } from '../application/ports/StateDeletionCommand';
import type { createFeatureUseCase } from '../application/use-cases/CreateFeature';
import type { deleteFeatureUseCase } from '../application/use-cases/DeleteFeature';
import type { getFeatureUseCase } from '../application/use-cases/GetFeature';
import type { listFeaturesWithMaturityUseCase } from '../application/use-cases/ListFeaturesWithMaturity';
import type { loadSamplesUseCase } from '../application/use-cases/LoadSamples';
import type { saveFeatureUseCase } from '../application/use-cases/SaveFeature';

/** What the behavior-model stores need from the app: the composition root provides it. */
export type BehaviorModelDependencies = {
  readonly useCases: {
    readonly createFeature: ReturnType<typeof createFeatureUseCase>;
    readonly deleteFeature: ReturnType<typeof deleteFeatureUseCase>;
    readonly deleteStateDefinition: StateDeletionCommand['execute'];
    readonly getFeature: ReturnType<typeof getFeatureUseCase>;
    readonly listFeaturesWithMaturity: ReturnType<typeof listFeaturesWithMaturityUseCase>;
    readonly loadSamples: ReturnType<typeof loadSamplesUseCase>;
    readonly saveFeature: ReturnType<typeof saveFeatureUseCase>;
  };
};

export const behaviorModelDependencies = createDependencySlot<BehaviorModelDependencies>();
