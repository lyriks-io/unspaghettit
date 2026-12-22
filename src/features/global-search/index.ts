/**
 * The public surface of the global-search feature: what other features may import from it.
 * Another feature imports `$features/global-search`, never a file inside this folder.
 */
export type { SearchDoc, SearchDomainInput, SearchProjectInput } from './domain/SearchDoc';
export { buildSearchDocs } from './domain/buildSearchDocs';
export { featureHref, surfaceTabFocus } from './domain/searchNav';
