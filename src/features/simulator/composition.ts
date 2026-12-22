/**
 * The composition seam of the simulator feature: what the browser composition root
 * (src/composition) wires. The feature's index also carries the scenario runner, which
 * needs Node (it keys its cache with node:crypto); this seam hands the browser only the
 * use case it runs, so the dashboard never loads that runner.
 */
export { simulateActionUseCase } from './application/use-cases/SimulateAction';
