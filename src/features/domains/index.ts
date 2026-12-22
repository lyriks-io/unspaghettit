/**
 * The public surface of the domains feature: what other features may import from it.
 * Another feature imports `$features/domains`, never a file inside this folder.
 */
export type { DomainRepository } from './application/ports/DomainRepository';
export type { DomainId } from './domain/value-objects/ids';
