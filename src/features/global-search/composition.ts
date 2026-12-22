/**
 * The composition seam of the global-search feature: the concrete adapters its
 * presentation layer uses, wired here so components and stores depend on this
 * seam rather than on infrastructure modules. It sits at the feature's root,
 * outside the layers, because handing out concrete adapters is its whole job.
 */
export { defaultSearchHost } from './infrastructure/adapters/defaultSearchHost';
export { globalSearchDependencies } from './presentation/dependencies';
