/**
 * The composition seam of the implementation-queue feature: what the browser
 * composition root (src/composition/browserContainer.ts) fills or wires. It sits at
 * the feature's root, outside the layers, because handing that out is its whole job.
 */
export { implementationQueueDependencies } from './presentation/dependencies';
