import { HostStateDeletionCommand, withProjectLibrary } from '../../composition/node.server';
import {
  DeleteStateDefinitionUseCase,
  type StateDeletionCommand
} from '../../features/behavior-model';
import { systemClock } from '../../shared/domain/Clock';
import { hostOwnsStateDeletion } from './hostIntegration';
import { getSnapshotRepository } from './snapshotRepository';
import { createSyncAwareFeatureRepository } from './syncAwareRepositories';
import { projectInvariantGuard } from '../../features/projects';

export function stateDeletionCommand(request: Request): StateDeletionCommand {
  if (hostOwnsStateDeletion()) {
    return new HostStateDeletionCommand(
      process.env.UNSPA_HOST_URL?.trim() ?? '',
      request.headers.get('cookie') ?? ''
    );
  }
  const { repo, projectRepo } = getSnapshotRepository();
  const features = withProjectLibrary(createSyncAwareFeatureRepository(repo), projectRepo);
  return new DeleteStateDefinitionUseCase(
    features,
    systemClock,
    projectInvariantGuard(features, projectRepo)
  );
}
