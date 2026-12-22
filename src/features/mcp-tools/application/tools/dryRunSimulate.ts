import {
  simulateActionUseCase,
  type SimulateActionInput,
  type SimulationResult
} from '$features/simulator';

export type DryRunSimulateInput = SimulateActionInput;

export type DryRunSimulateOutput = SimulationResult;

const simulate = simulateActionUseCase();

export const dryRunSimulateTool = (input: DryRunSimulateInput): DryRunSimulateOutput =>
  simulate(input);
