/**
 * The public surface of the simulator feature: what other features may import from it.
 * Another feature imports `$features/simulator`, never a file inside this folder.
 */
export { runScenariosUseCase } from './application/use-cases/RunScenarios';
export { simulateActionUseCase } from './application/use-cases/SimulateAction';
export type { SimulateActionInput } from './application/use-cases/SimulateAction';
export { simulateSteps, WalkStepNotFoundError } from './application/use-cases/SimulateSteps';
export type { WalkStep } from './application/use-cases/SimulateSteps';
export { DEFAULT_MAX_COMBOS, parameterCombinations } from './domain/ParameterDomains';
export type { RunScenariosOutput, ScenarioRunResult } from './domain/ScenarioRunResult';
export { scenarioScopeOfChange } from './domain/ScenarioScope';
export type { SimulationResult } from './domain/SimulationResult';
export { simulate } from './domain/SimulatorEngine';
export { exploreStateSpace } from './domain/StateExplorer';
export type { ExplorationReport, ExplorerOptions } from './domain/StateExplorer';
export { analyzeSurfaceReachability } from './domain/SurfaceReachability';
export type { SurfaceReachabilityReport } from './domain/SurfaceReachability';
