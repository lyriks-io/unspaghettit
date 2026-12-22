/**
 * The public surface of the implementation-queue feature: what other features may import from it.
 * Another feature imports `$features/implementation-queue`, never a file inside this folder.
 */
export { dequeueQueueItemUseCase } from './application/use-cases/DequeueQueueItem';
export {
  ActionNotInFeatureError,
  enqueueQueueItemUseCase,
  FeatureNotInProjectError,
  ProjectNotFoundForQueueError,
  SurfaceNotInFeatureError
} from './application/use-cases/EnqueueQueueItem';
export { getNextQueuedUseCase } from './application/use-cases/GetNextQueued';
export { listQueueUseCase } from './application/use-cases/ListQueue';
export type { QueueView } from './application/use-cases/ListQueue';
export { moveQueueItemUseCase } from './application/use-cases/MoveQueueItem';
export { setQueueItemTargetUseCase } from './application/use-cases/SetQueueItemTarget';
export {
  asQueueItemId,
  clampPercent,
  describeQueueTarget,
  isEmptyTarget,
  queueItemKey
} from './domain/entities/QueueItem';
export type {
  QueueItem,
  QueueItemId,
  QueueTarget,
  QueueTargetMetric
} from './domain/entities/QueueItem';
