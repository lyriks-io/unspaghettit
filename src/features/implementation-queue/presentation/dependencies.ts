import { createDependencySlot } from '$shared/presentation/composition/dependencySlot';
import type { dequeueQueueItemUseCase } from '../application/use-cases/DequeueQueueItem';
import type { listQueueUseCase } from '../application/use-cases/ListQueue';
import type { moveQueueItemUseCase } from '../application/use-cases/MoveQueueItem';

/** What the queue store needs from the app: the composition root provides it. */
export type ImplementationQueueDependencies = {
  readonly useCases: {
    readonly dequeueQueueItem: ReturnType<typeof dequeueQueueItemUseCase>;
    readonly listQueue: ReturnType<typeof listQueueUseCase>;
    readonly moveQueueItem: ReturnType<typeof moveQueueItemUseCase>;
  };
};

export const implementationQueueDependencies =
  createDependencySlot<ImplementationQueueDependencies>();
