import { browser } from '$app/environment';
import {
  HttpStateDeletionCommand,
  HttpFeatureRepository,
  InMemoryFeatureRepository,
  seedFeatures
} from '$features/behavior-model/composition';
import { HttpProjectRepository, InMemoryProjectRepository } from '$features/projects/composition';
import { HttpDomainRepository, InMemoryDomainRepository } from '$features/domains/composition';
import {
  HttpImplementationStatusRepository,
  InMemoryImplementationStatusRepository
} from '$features/implementation-status/composition';
import {
  HttpTagPaletteRepository,
  InMemoryTagPaletteRepository,
  HttpTagOperations,
  UseCaseTagOperations
} from '$features/tag-palette/composition';
import { systemClock } from '$shared/domain/Clock';
import { createContainer, type Container } from './container';
import { sampleFeatureSnapshots, sampleProjectSnapshots } from './sampleSnapshots';

let cached: Container | null = null;

export const getBrowserContainer = async (): Promise<Container> => {
  if (cached) return cached;
  const repository = browser ? new HttpFeatureRepository() : new InMemoryFeatureRepository();
  const projectRepository = browser ? new HttpProjectRepository() : new InMemoryProjectRepository();
  const domainRepository = browser ? new HttpDomainRepository() : new InMemoryDomainRepository();
  const statusRepository = browser
    ? new HttpImplementationStatusRepository()
    : new InMemoryImplementationStatusRepository();
  const tagPaletteRepository = browser
    ? new HttpTagPaletteRepository()
    : new InMemoryTagPaletteRepository();
  const tagOperations = browser
    ? new HttpTagOperations()
    : new UseCaseTagOperations({
        projects: projectRepository,
        features: repository,
        palette: tagPaletteRepository,
        clock: systemClock
      });
  const container = createContainer({
    stateDeletion: browser ? new HttpStateDeletionCommand() : undefined,
    repository,
    projectRepository,
    domainRepository,
    statusRepository,
    tagPaletteRepository,
    tagOperations,
    samples: [...seedFeatures, ...sampleFeatureSnapshots],
    projectSamples: sampleProjectSnapshots
  });
  cached = container;
  return container;
};
