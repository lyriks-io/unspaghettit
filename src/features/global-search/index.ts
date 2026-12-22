/**
 * The public surface of the global-search feature: what other features may import from it.
 * Another feature imports `$features/global-search`, never a file inside this folder.
 */
export { featureHref, surfaceTabFocus } from './domain/searchNav';
