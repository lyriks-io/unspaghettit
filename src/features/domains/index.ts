/**
 * The public surface of the domains feature: what other features may import from it.
 * Another feature imports `$features/domains`, never a file inside this folder.
 */
export type { DomainRepository } from './application/ports/DomainRepository';
export { addProjectToDomainUseCase } from './application/use-cases/AddProjectToDomain';
export { createDomainUseCase } from './application/use-cases/CreateDomain';
export { deleteDomainUseCase } from './application/use-cases/DeleteDomain';
export { getDomainUseCase } from './application/use-cases/GetDomain';
export { listDomainsUseCase } from './application/use-cases/ListDomains';
export { removeProjectFromDomainUseCase } from './application/use-cases/RemoveProjectFromDomain';
export { saveDomainUseCase } from './application/use-cases/SaveDomain';
export type { Domain } from './domain/entities/Domain';
export { asDomainId } from './domain/value-objects/ids';
export type { DomainId } from './domain/value-objects/ids';
