/**
 * The composition seam of the projects feature: the concrete adapters its
 * presentation layer uses, wired here so components and stores depend on this
 * seam rather than on infrastructure modules. It sits at the feature's root,
 * outside the layers, because handing out concrete adapters is its whole job.
 */
export {
  decryptBundle,
  encryptBundle,
  MalformedEnvelopeError,
  WeakPassphraseError,
  WrongPassphraseError
} from './infrastructure/io/bundleCrypto';
export { HttpProjectRepository } from './infrastructure/persistence/HttpProjectRepository';
export { InMemoryProjectRepository } from './infrastructure/persistence/InMemoryProjectRepository';
export { projectsDependencies } from './presentation/dependencies';
