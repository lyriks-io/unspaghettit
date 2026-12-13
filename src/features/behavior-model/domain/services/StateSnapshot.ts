import type { StateDefinition } from '../entities/StateDefinition';
import { readPath, splitPath, type StateSnapshot } from '../value-objects/StatePath';
import type { StateValue } from '../value-objects/StateValue';

export const buildInitialSnapshot = (
  definitions: readonly StateDefinition[]
): StateSnapshot => {
  // One object built in place, the same as writing each default in turn with
  // writePath but without copying the whole snapshot at every state (a project
  // of thousands of states spent seconds there). Only objects made here are
  // written into: a default that is itself an object is copied before a deeper
  // path is written inside it, exactly as writePath would.
  const root: { [k: string]: StateValue } = {};
  const made = new WeakSet<object>([root]);
  for (const def of definitions) {
    const segments = splitPath(def.path);
    if (segments.length === 0) continue;
    let cursor = root;
    for (let i = 0; i < segments.length - 1; i += 1) {
      const segment = segments[i] as string;
      const existing = cursor[segment];
      let child: { [k: string]: StateValue };
      if (existing && typeof existing === 'object' && !Array.isArray(existing)) {
        child = made.has(existing) ? (existing as { [k: string]: StateValue }) : { ...(existing as StateSnapshot) };
      } else {
        child = {};
      }
      made.add(child);
      cursor[segment] = child;
      cursor = child;
    }
    cursor[segments[segments.length - 1] as string] = def.defaultValue;
  }
  return root;
};

/**
 * The declarations a run of one feature starts from when other features of its
 * project are seeded beside it: the feature's own first, then every other
 * feature's for a path not declared yet. The first declaration of a path wins,
 * so the feature being checked always starts from its own value, and a path two
 * other features declare starts from the first of them. The exploration, the
 * step-by-step simulation and the solver all start from this same state.
 */
export const startingDeclarations = (
  own: readonly StateDefinition[],
  others: readonly StateDefinition[] = []
): StateDefinition[] => {
  const seen = new Set<string>();
  const out: StateDefinition[] = [];
  for (const def of [...own, ...others]) {
    const path = String(def.path);
    if (seen.has(path)) continue;
    seen.add(path);
    out.push(def);
  }
  return out;
};

/**
 * A starting snapshot with the other features' state filled in: their
 * defaults, only for a path the checked feature does not declare and the
 * snapshot does not already set, following startingDeclarations. Used wherever
 * a project invariant may read another feature's state.
 */
export const seedOtherFeatureDefaults = (
  snapshot: StateSnapshot,
  own: readonly StateDefinition[],
  others: readonly StateDefinition[]
): StateSnapshot => {
  const ownPaths = new Set(own.map((def) => String(def.path)));
  return fillMissing(snapshot, startingDeclarations(own, others), (path) => ownPaths.has(path));
};

/**
 * seedOtherFeatureDefaults prepared once for many snapshots: a run of one
 * feature seeds every scenario with the same other features, and walking
 * every state of the project for each scenario took most of a project run.
 * A declaration only reads and writes under the first segment of its path, so
 * what a snapshot does not set at all is filled once, here, and a snapshot
 * then pays only for the roots it sets itself. The answer is the one
 * seedOtherFeatureDefaults gives, key order included; the objects filled
 * here are shared by every snapshot seeded, and are never written into.
 */
export const otherFeatureSeeder = (
  own: readonly StateDefinition[],
  others: readonly StateDefinition[]
): ((snapshot: StateSnapshot) => StateSnapshot) => {
  const ownPaths = new Set(own.map((def) => String(def.path)));
  const seeded = startingDeclarations(own, others).filter((def) => !ownPaths.has(String(def.path)));
  if (seeded.length === 0) return (snapshot) => snapshot;
  const byRoot = new Map<string, StateDefinition[]>();
  for (const def of seeded) {
    const root = splitPath(def.path)[0] as string;
    const declared = byRoot.get(root);
    if (declared) declared.push(def);
    else byRoot.set(root, [def]);
  }
  const whole = fillMissing({}, seeded);
  const wholeRoots = Object.keys(whole);
  return (snapshot) => {
    const set = Object.keys(snapshot);
    if (set.length === 0) return whole;
    const taken = new Set(set);
    const out: { [k: string]: StateValue } = {};
    let changed = false;
    for (const key of set) {
      const value = snapshot[key] as StateValue;
      const declared = byRoot.get(key);
      const filled = declared ? (fillMissing({ [key]: value }, declared)[key] as StateValue) : value;
      if (filled !== value) changed = true;
      out[key] = filled;
    }
    for (const key of wholeRoots) {
      if (taken.has(key)) continue;
      out[key] = whole[key] as StateValue;
      changed = true;
    }
    return changed ? out : snapshot;
  };
};

/**
 * Fill paths declared in `definitions` that are missing from `snapshot` with
 * their `defaultValue`. Existing values (including `null`) are preserved.
 * Used by the simulator so callers may pass partial snapshots without
 * triggering invariant/condition failures on undefined paths.
 */
export const mergeSnapshotWithDefaults = (
  snapshot: StateSnapshot,
  definitions: readonly StateDefinition[]
): StateSnapshot => {
  return fillMissing(snapshot, definitions);
};

/**
 * Each declared path the snapshot lacks, set to its default: the same as
 * writing them one by one with writePath, built in place in one pass. A
 * write copied the whole root and every object on its path, so a project of
 * thousands of states spent seconds per scenario (and per step) here. Only
 * objects made here are written into; any other object on a path is copied
 * once before its first write, as writePath would. The snapshot itself is
 * never changed, and comes back as is when nothing was missing.
 */
const fillMissing = (
  snapshot: StateSnapshot,
  definitions: readonly StateDefinition[],
  skip?: (path: string) => boolean
): StateSnapshot => {
  let root: { [k: string]: StateValue } | null = null;
  const made = new WeakSet<object>();
  for (const def of definitions) {
    if (skip?.(String(def.path))) continue;
    if (readPath(root ?? snapshot, def.path) !== undefined) continue;
    const segments = splitPath(def.path);
    if (segments.length === 0) continue;
    if (!root) {
      root = { ...snapshot };
      made.add(root);
    }
    let cursor = root;
    for (let i = 0; i < segments.length - 1; i += 1) {
      const segment = segments[i] as string;
      const existing = cursor[segment];
      let child: { [k: string]: StateValue };
      if (existing && typeof existing === 'object' && !Array.isArray(existing)) {
        child = made.has(existing) ? (existing as { [k: string]: StateValue }) : { ...(existing as StateSnapshot) };
      } else {
        child = {};
      }
      made.add(child);
      cursor[segment] = child;
      cursor = child;
    }
    cursor[segments[segments.length - 1] as string] = def.defaultValue;
  }
  return root ?? snapshot;
};

export const cloneSnapshot = (snapshot: StateSnapshot): StateSnapshot =>
  JSON.parse(JSON.stringify(snapshot)) as StateSnapshot;
