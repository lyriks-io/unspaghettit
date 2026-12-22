/**
 * The composition seam of the domains feature: the concrete adapters the browser composition
 * root (src/composition/browserContainer.ts) wires, and the ones its presentation layer uses.
 * It sits at the feature's root, outside the layers, because handing out concrete adapters
 * is its whole job.
 */
export { HttpDomainRepository } from './infrastructure/persistence/HttpDomainRepository';
export { InMemoryDomainRepository } from './infrastructure/persistence/InMemoryDomainRepository';
