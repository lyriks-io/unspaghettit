/**
 * The public surface of the implementation-queue feature: what other features may import from it.
 * Another feature imports `$features/implementation-queue`, never a file inside this folder.
 */
export type { QueueView } from './application/use-cases/ListQueue';
export {
  asQueueItemId,
  clampPercent,
  isEmptyTarget,
  queueItemKey
} from './domain/entities/QueueItem';
export type {
  QueueItem,
  QueueItemId,
  QueueTarget,
  QueueTargetMetric
} from './domain/entities/QueueItem';
