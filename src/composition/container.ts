/**
 * The composition root: the one place that knows every feature's use cases and
 * adapters and wires them together. It lives outside src/shared so the shared
 * kernel depends on no feature; browserContainer.ts builds it for the dashboard.
 */
import { systemClock, type Clock } from '$shared/domain/Clock';
import {
  type StateDeletionCommand,
  DeleteStateDefinitionUseCase,
  type Feature,
  type FeatureRepository,
  createFeatureUseCase,
  deleteFeatureUseCase,
  getFeatureUseCase,
  getFeatureCardUseCase,
  listFeaturesUseCase,
  listFeaturesWithMaturityUseCase,
  loadSamplesUseCase,
  saveFeatureUseCase,
  mutateFeatureUseCase
} from '$features/behavior-model';
import { cryptoIdGenerator, type IdGenerator } from '$shared/domain/IdGenerator';
import { simulateActionUseCase } from '$features/simulator/composition';
import { scoreFeatureUseCase } from '$features/maturity';
import {
  type Project,
  type ProjectRepository,
  createProjectUseCase,
  deleteProjectUseCase,
  getProjectUseCase,
  listProjectsUseCase,
  saveProjectUseCase,
  addFeatureToProjectUseCase,
  removeFeatureFromProjectUseCase,
  moveFeatureInProjectUseCase,
  getProjectAggregateUseCase,
  projectInvariantGuard,
  findProjectContainingFeatureUseCase
} from '$features/projects';
import {
  enqueueQueueItemUseCase,
  dequeueQueueItemUseCase,
  moveQueueItemUseCase,
  listQueueUseCase,
  setQueueItemTargetUseCase
} from '$features/implementation-queue';
import {
  type DomainRepository,
  createDomainUseCase,
  deleteDomainUseCase,
  getDomainUseCase,
  listDomainsUseCase,
  saveDomainUseCase,
  addProjectToDomainUseCase,
  removeProjectFromDomainUseCase
} from '$features/domains';
import type { ImplementationStatusRepository } from '$features/implementation-status';
import {
  type TagPaletteRepository,
  type TagOperations,
  getTagPaletteUseCase,
  setTagTypeColorUseCase
} from '$features/tag-palette';

export type Container = {
  readonly repository: FeatureRepository;
  readonly projectRepository: ProjectRepository;
  readonly domainRepository: DomainRepository;
  readonly statusRepository: ImplementationStatusRepository;
  readonly tagPaletteRepository: TagPaletteRepository;
  readonly tagOperations: TagOperations;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly useCases: {
    readonly createFeature: ReturnType<typeof createFeatureUseCase>;
    readonly saveFeature: ReturnType<typeof saveFeatureUseCase>;
    readonly mutateFeature: ReturnType<typeof mutateFeatureUseCase>;
    readonly deleteFeature: ReturnType<typeof deleteFeatureUseCase>;
    readonly deleteStateDefinition: StateDeletionCommand['execute'];
    readonly listFeatures: ReturnType<typeof listFeaturesUseCase>;
    readonly listFeaturesWithMaturity: ReturnType<typeof listFeaturesWithMaturityUseCase>;
    readonly getFeature: ReturnType<typeof getFeatureUseCase>;
    readonly getFeatureCard: ReturnType<typeof getFeatureCardUseCase>;
    readonly loadSamples: ReturnType<typeof loadSamplesUseCase>;
    readonly simulateAction: ReturnType<typeof simulateActionUseCase>;
    readonly scoreFeature: ReturnType<typeof scoreFeatureUseCase>;
    readonly createProject: ReturnType<typeof createProjectUseCase>;
    readonly saveProject: ReturnType<typeof saveProjectUseCase>;
    readonly deleteProject: ReturnType<typeof deleteProjectUseCase>;
    readonly getProject: ReturnType<typeof getProjectUseCase>;
    readonly listProjects: ReturnType<typeof listProjectsUseCase>;
    readonly addFeatureToProject: ReturnType<typeof addFeatureToProjectUseCase>;
    readonly removeFeatureFromProject: ReturnType<typeof removeFeatureFromProjectUseCase>;
    readonly moveFeatureInProject: ReturnType<typeof moveFeatureInProjectUseCase>;
    readonly getProjectAggregate: ReturnType<typeof getProjectAggregateUseCase>;
    readonly findProjectContainingFeature: ReturnType<typeof findProjectContainingFeatureUseCase>;
    readonly createDomain: ReturnType<typeof createDomainUseCase>;
    readonly saveDomain: ReturnType<typeof saveDomainUseCase>;
    readonly deleteDomain: ReturnType<typeof deleteDomainUseCase>;
    readonly getDomain: ReturnType<typeof getDomainUseCase>;
    readonly listDomains: ReturnType<typeof listDomainsUseCase>;
    readonly addProjectToDomain: ReturnType<typeof addProjectToDomainUseCase>;
    readonly removeProjectFromDomain: ReturnType<typeof removeProjectFromDomainUseCase>;
    readonly enqueueQueueItem: ReturnType<typeof enqueueQueueItemUseCase>;
    readonly dequeueQueueItem: ReturnType<typeof dequeueQueueItemUseCase>;
    readonly moveQueueItem: ReturnType<typeof moveQueueItemUseCase>;
    readonly listQueue: ReturnType<typeof listQueueUseCase>;
    readonly setQueueItemTarget: ReturnType<typeof setQueueItemTargetUseCase>;
    readonly getTagPalette: ReturnType<typeof getTagPaletteUseCase>;
    readonly setTagTypeColor: ReturnType<typeof setTagTypeColorUseCase>;
    readonly renameTag: TagOperations['renameTag'];
  };
};

export const createContainer = (deps: {
  stateDeletion?: StateDeletionCommand;
  repository: FeatureRepository;
  projectRepository: ProjectRepository;
  domainRepository: DomainRepository;
  statusRepository: ImplementationStatusRepository;
  tagPaletteRepository: TagPaletteRepository;
  tagOperations: TagOperations;
  samples: readonly Feature[];
  projectSamples: readonly Project[];
  clock?: Clock;
  ids?: IdGenerator;
}): Container => {
  const clock = deps.clock ?? systemClock;
  const ids = deps.ids ?? cryptoIdGenerator;
  const repository = deps.repository;
  const projectRepository = deps.projectRepository;
  const domainRepository = deps.domainRepository;
  const statusRepository = deps.statusRepository;
  const tagPaletteRepository = deps.tagPaletteRepository;
  const tagOperations = deps.tagOperations;
  return {
    repository,
    projectRepository,
    domainRepository,
    statusRepository,
    tagPaletteRepository,
    tagOperations,
    clock,
    ids,
    useCases: {
      createFeature: createFeatureUseCase({ repository, clock, ids }),
      saveFeature: saveFeatureUseCase({ repository, clock }),
      // A dashboard edit that would leave a project invariant reading a state
      // no feature declares any more is refused, as on the MCP.
      mutateFeature: mutateFeatureUseCase({
        repository,
        clock,
        guard: projectInvariantGuard(repository, projectRepository)
      }),
      deleteFeature: deleteFeatureUseCase({ repository }),
      deleteStateDefinition: (input) =>
        (
          deps.stateDeletion ??
          new DeleteStateDefinitionUseCase(
            repository,
            clock,
            projectInvariantGuard(repository, projectRepository)
          )
        ).execute(input),
      listFeatures: listFeaturesUseCase({ repository }),
      listFeaturesWithMaturity: listFeaturesWithMaturityUseCase({ repository, statusRepository }),
      getFeature: getFeatureUseCase({ repository }),
      getFeatureCard: getFeatureCardUseCase({ repository, statusRepository }),
      loadSamples: loadSamplesUseCase({
        repository,
        projectRepository,
        samples: deps.samples,
        projectSamples: deps.projectSamples
      }),
      simulateAction: simulateActionUseCase(),
      scoreFeature: scoreFeatureUseCase(),
      createProject: createProjectUseCase({ repository: projectRepository, clock, ids }),
      saveProject: saveProjectUseCase({ repository: projectRepository, clock }),
      deleteProject: deleteProjectUseCase({ repository: projectRepository }),
      getProject: getProjectUseCase({ repository: projectRepository }),
      listProjects: listProjectsUseCase({ repository: projectRepository }),
      addFeatureToProject: addFeatureToProjectUseCase({
        repository: projectRepository,
        clock
      }),
      removeFeatureFromProject: removeFeatureFromProjectUseCase({
        repository: projectRepository,
        clock
      }),
      moveFeatureInProject: moveFeatureInProjectUseCase({
        repository: projectRepository,
        clock
      }),
      getProjectAggregate: getProjectAggregateUseCase({
        projects: projectRepository,
        features: repository
      }),
      findProjectContainingFeature: findProjectContainingFeatureUseCase({
        repository: projectRepository
      }),
      createDomain: createDomainUseCase({ repository: domainRepository, clock, ids }),
      saveDomain: saveDomainUseCase({ repository: domainRepository, clock }),
      deleteDomain: deleteDomainUseCase({ repository: domainRepository }),
      getDomain: getDomainUseCase({ repository: domainRepository }),
      listDomains: listDomainsUseCase({ repository: domainRepository }),
      addProjectToDomain: addProjectToDomainUseCase({
        repository: domainRepository,
        clock
      }),
      removeProjectFromDomain: removeProjectFromDomainUseCase({
        repository: domainRepository,
        clock
      }),
      enqueueQueueItem: enqueueQueueItemUseCase({
        projects: projectRepository,
        features: repository,
        clock,
        ids
      }),
      dequeueQueueItem: dequeueQueueItemUseCase({
        projects: projectRepository,
        clock
      }),
      moveQueueItem: moveQueueItemUseCase({
        projects: projectRepository,
        clock
      }),
      listQueue: listQueueUseCase({
        projects: projectRepository,
        features: repository
      }),
      setQueueItemTarget: setQueueItemTargetUseCase({
        projects: projectRepository,
        clock
      }),
      getTagPalette: getTagPaletteUseCase({ repository: tagPaletteRepository }),
      setTagTypeColor: setTagTypeColorUseCase({ repository: tagPaletteRepository }),
      renameTag: (input) => tagOperations.renameTag(input)
    }
  };
};
