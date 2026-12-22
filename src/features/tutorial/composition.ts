/**
 * The composition seam of the tutorial feature: the concrete adapters its
 * presentation layer uses, wired here so components and stores depend on this
 * seam rather than on infrastructure modules. It sits at the feature's root,
 * outside the layers, because handing out concrete adapters is its whole job.
 */
export { firstFeatureTour } from './infrastructure/tours/firstFeatureTour';
export { SharedSpecEventBusAdapter } from './infrastructure/adapters/SharedSpecEventBusAdapter';
