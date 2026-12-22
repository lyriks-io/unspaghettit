/**
 * The composition seam of the behavior-model feature: the concrete adapters its
 * presentation layer uses, wired here so components and stores depend on this
 * seam rather than on infrastructure modules. It sits at the feature's root,
 * outside the layers, because handing out concrete adapters is its whole job.
 */
export { HttpFeatureRepository } from './infrastructure/persistence/HttpFeatureRepository';
export { HttpStateDeletionCommand } from './infrastructure/persistence/HttpStateDeletionCommand';
export { InMemoryFeatureRepository } from './infrastructure/persistence/InMemoryFeatureRepository';
export { seedFeatures } from './infrastructure/seed/seedFeatures';
export { behaviorModelDependencies } from './presentation/dependencies';
