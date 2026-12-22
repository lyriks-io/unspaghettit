/**
 * The public surface of the app-shell feature: what other features may import from it.
 * Another feature imports `$features/app-shell`, never a file inside this folder. Its
 * Svelte components and browser helpers live in `$features/app-shell/ui`.
 */
export { isEmbedded, isLyriksBrand } from './domain/hostBrand';
