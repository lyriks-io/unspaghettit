import { createDependencySlot } from '$shared/presentation/composition/dependencySlot';
import type { TagOperations } from '../application/ports/TagOperations';
import type { getTagPaletteUseCase } from '../application/use-cases/GetTagPalette';
import type { setTagTypeColorUseCase } from '../application/use-cases/SetTagTypeColor';

/** What the tag-palette store needs from the app: the composition root provides it. */
export type TagPaletteDependencies = {
  readonly useCases: {
    readonly getTagPalette: ReturnType<typeof getTagPaletteUseCase>;
    readonly renameTag: TagOperations['renameTag'];
    readonly setTagTypeColor: ReturnType<typeof setTagTypeColorUseCase>;
  };
};

export const tagPaletteDependencies = createDependencySlot<TagPaletteDependencies>();
