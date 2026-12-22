/**
 * A slot a feature's presentation reads its dependencies from, and the composition
 * root fills once at the app root. A store asks the slot instead of importing the
 * composition root, so the dependency points from the root to the features.
 *
 * A read made before the root has filled the slot waits for it, so the order in
 * which modules load does not matter.
 */
export type DependencySlot<T> = {
  /** Called by the composition root: how to resolve the dependencies. */
  readonly fill: (resolve: () => Promise<T>) => void;
  /** Called by the feature: the dependencies, once the root has filled the slot. */
  readonly get: () => Promise<T>;
};

export const createDependencySlot = <T>(): DependencySlot<T> => {
  let resolve: (() => Promise<T>) | null = null;
  let filled: (value: () => Promise<T>) => void = () => {};
  const ready = new Promise<() => Promise<T>>((done) => {
    filled = done;
  });
  return {
    fill: (next) => {
      resolve = next;
      filled(next);
    },
    get: () => (resolve ? resolve() : ready.then((next) => next()))
  };
};
