/**
 * The public surface of the tag-palette feature: what code outside it (another feature, the MCP
 * server, the routes, the composition root) may import. Its Svelte components and stores live in
 * `$features/tag-palette/ui`.
 */
export type { TagOperations } from './application/ports/TagOperations';
export type { TagPaletteRepository } from './application/ports/TagPaletteRepository';
export { getTagPaletteUseCase } from './application/use-cases/GetTagPalette';
export { renameTagUseCase } from './application/use-cases/RenameTag';
export { setTagTypeColorUseCase } from './application/use-cases/SetTagTypeColor';
