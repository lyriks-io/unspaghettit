/**
 * The public surface of the projects feature: what other features may import from it.
 * Another feature imports `$features/projects`, never a file inside this folder.
 */
export type { ProjectRepository, ProjectSummary } from './application/ports/ProjectRepository';
export { findOwningProject, listAllProjects } from './application/services/bulkRead';
export { projectInvariantGuard } from './application/services/projectInvariantGuard';
export { addFeatureToProjectUseCase } from './application/use-cases/AddFeatureToProject';
export { createProjectUseCase } from './application/use-cases/CreateProject';
export { deleteProjectUseCase } from './application/use-cases/DeleteProject';
export { findProjectContainingFeatureUseCase } from './application/use-cases/FindProjectContainingFeature';
export { getProjectUseCase } from './application/use-cases/GetProject';
export { getProjectAggregateUseCase } from './application/use-cases/GetProjectAggregate';
export type { ProjectAggregateRead } from './application/use-cases/GetProjectAggregate';
export {
  BundleValidationError,
  importProjectBundleUseCase
} from './application/use-cases/ImportProjectBundle';
export { listProjectsUseCase } from './application/use-cases/ListProjects';
export { moveFeatureInProjectUseCase } from './application/use-cases/MoveFeatureInProject';
export { removeFeatureFromProjectUseCase } from './application/use-cases/RemoveFeatureFromProject';
export { saveProjectUseCase } from './application/use-cases/SaveProject';
export type { Project } from './domain/entities/Project';
export type { ProjectBundleV1 } from './domain/entities/ProjectBundle';
export type { StateVariable } from './domain/entities/StateVariable';
export {
  inheritedData,
  inheritedEvents,
  inheritedResources,
  inheritedTransitions
} from './domain/services/InheritedFromProject';
export {
  declareCoreFeature,
  removeCoreFeature,
  updateCoreFeature
} from './domain/services/coreFeatures';
export {
  ALL_LIBRARY_KINDS,
  danglingLibraryRefs,
  findInLibrary,
  linkLibraryRef,
  putLibraryEntity,
  putLibraryPersona,
  putLibraryResource,
  removeFromLibrary,
  resolveLibraryRefs,
  stripLibraryRefs,
  unlinkLibraryRef
} from './domain/services/projectLibrary';
export type { LibraryKind } from './domain/services/projectLibrary';
export {
  projectionPathIssues,
  projectStateVariables,
  stateCoherenceIssues,
  stateDeclarationIssues
} from './domain/services/stateRegistry';
export { asProjectId, asStateVariableId } from './domain/value-objects/ids';
export type { ProjectId, StateVariableId } from './domain/value-objects/ids';
