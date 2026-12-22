/**
 * The composition seam of the tag-palette feature: the concrete adapters the browser composition
 * root (src/composition/browserContainer.ts) wires, and the ones its presentation layer uses.
 * It sits at the feature's root, outside the layers, because handing out concrete adapters
 * is its whole job.
 */
export { HttpTagOperations } from './infrastructure/adapters/HttpTagOperations';
export { UseCaseTagOperations } from './infrastructure/adapters/UseCaseTagOperations';
export { HttpTagPaletteRepository } from './infrastructure/persistence/HttpTagPaletteRepository';
export { InMemoryTagPaletteRepository } from './infrastructure/persistence/InMemoryTagPaletteRepository';
export { tagPaletteDependencies } from './presentation/dependencies';
