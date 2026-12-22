/**
 * The public surface of the projects feature: what other features may import from it.
 * Another feature imports `$features/projects`, never a file inside this folder.
 */
export type { ProjectRepository } from './application/ports/ProjectRepository';
export { projectInvariantGuard } from './application/services/projectInvariantGuard';
export type { Project } from './domain/entities/Project';
export type { StateVariable } from './domain/entities/StateVariable';
export {
  inheritedData,
  inheritedEvents,
  inheritedResources,
  inheritedTransitions
} from './domain/services/InheritedFromProject';
export { asProjectId } from './domain/value-objects/ids';
export type { ProjectId, StateVariableId } from './domain/value-objects/ids';
