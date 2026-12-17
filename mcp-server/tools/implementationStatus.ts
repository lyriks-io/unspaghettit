import { readFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { z } from 'zod';
import {
  asActionId,
  asFeatureId,
  asSurfaceId
} from '../../src/features/behavior-model/domain/value-objects/ids';
import type { Feature } from '../../src/features/behavior-model/domain/entities/Feature';
import {
  closestStateKeys,
  stateRenameTargets
} from '../../src/features/behavior-model/domain/services/StateRenames';
import { asProjectId } from '../../src/features/projects/domain/value-objects/ids';
import {
  ActionNotFoundForReportError,
  FeatureNotFoundForReportError,
  SurfaceNotFoundForReportError,
  type ReportEntityInput
} from '../../src/features/implementation-status/application/use-cases/ReportImplementationStatus';
import type {
  AuditMeta,
  EntityType,
  ExtraTag,
  TagLocation
} from '../../src/features/implementation-status/domain/ImplementationStatus';
import { readScenarioResults } from '../../src/features/implementation-status/domain/ImplementationStatus';
import {
  buildSpanEvidenceMap,
  enrichLocation,
  sliceAround,
  type SpanEvidence
} from '../../src/features/implementation-status/domain/CodeEvidence';
import type { AdoptionSourceMeta } from '../../src/features/source-provenance/domain/CodeAdoption';
import { writeRepoLink, type BehavioralIndex, type IndexEntry, type RepoLink } from '../repo-link';
import type { RepoContext } from '../server';
import { errorText, text, type ToolDeps } from './_shared';
import { inlineIndexSchema, isIndexSourceError, resolveIndexSource } from './_index-source';
import { buildCriteriaIndexReport, criteriaEvidenceFromIndex } from './_criteria-index';
import {
  criteriaEvidenceReport,
  verifiedActionsOf
} from '../../src/features/implementation-status/domain/CriteriaEvidence';
import { trackTokens } from '../metrics';
import { readStatusDisabled } from '../../src/features/implementation-status/domain/DisabledStatus';
import { readStatusAgainstSpec } from '../../src/features/implementation-status/application/use-cases/ReadStatusAgainstSpec';
import { expandFeatureId, expandIdInFeature } from './short-ids';

/** Read audit metadata for a given index key from .unspa.json, if available. */
const readAuditMeta = (repoContext: RepoContext | undefined, indexKey: string): AuditMeta | undefined => {
  if (!repoContext?.linkPath) return undefined;
  try {
    const raw = JSON.parse(readFileSync(repoContext.linkPath, 'utf8')) as { index?: Record<string, unknown> };
    const entry = raw.index?.[indexKey];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return undefined;
    const e = entry as Record<string, unknown>;
    const meta: Record<string, unknown> = {};
    if (typeof e.auditedAt === 'string') meta.auditedAt = e.auditedAt;
    if (typeof e.gitCommit === 'string') meta.gitCommit = e.gitCommit;
    if (typeof e.specVersion === 'string') meta.specVersion = e.specVersion;
    if (typeof e.kind === 'string') meta.kind = e.kind;
    if (typeof e.testFile === 'string') meta.testFile = e.testFile;
    if (Array.isArray(e.relatedFiles)) {
      meta.relatedFiles = (e.relatedFiles as unknown[]).filter(
        (f): f is { file: string; line: number; role: string } =>
          typeof f === 'object' && f !== null && typeof (f as Record<string, unknown>).file === 'string'
      );
    }
    if (Array.isArray(e.knownGaps)) {
      meta.knownGaps = (e.knownGaps as unknown[]).filter((g): g is string => typeof g === 'string');
    }
    if (typeof e.verifiedAt === 'string' && e.verifiedAt.length > 0) meta.verifiedAt = e.verifiedAt;
    const scenarioResults = readScenarioResults(e.scenarioResults);
    if (scenarioResults) meta.scenarioResults = scenarioResults;
    return Object.keys(meta).length > 0 ? (meta as AuditMeta) : undefined;
  } catch {
    return undefined;
  }
};

/** Extract AuditMeta directly from a typed IndexEntry (no file I/O needed). */
const extractAuditMeta = (entry: IndexEntry): AuditMeta | undefined => {
  const meta: Record<string, unknown> = {};
  if (entry.auditedAt !== undefined) meta.auditedAt = entry.auditedAt;
  if (entry.gitCommit !== undefined) meta.gitCommit = entry.gitCommit;
  if (entry.specVersion !== undefined) meta.specVersion = entry.specVersion;
  if (entry.kind !== undefined) meta.kind = entry.kind;
  if (entry.testFile !== undefined) meta.testFile = entry.testFile;
  if (entry.relatedFiles !== undefined) meta.relatedFiles = entry.relatedFiles;
  if (entry.knownGaps !== undefined) meta.knownGaps = entry.knownGaps;
  // Proof against the code (`unspa coverage ingest`). It used to stop here, so a
  // host syncing an inline index could never show it. The meta is rebuilt from
  // the entry on every report, which is what clears it: an entry synced later
  // without the stamp leaves no stale proof behind.
  if (typeof entry.verifiedAt === 'string' && entry.verifiedAt.length > 0) {
    meta.verifiedAt = entry.verifiedAt;
  }
  // Each scenario's last result travels the same way, so a reader can tell a
  // scenario that failed from one nothing ran; a malformed result is dropped.
  const scenarioResults = readScenarioResults(entry.scenarioResults);
  if (scenarioResults) meta.scenarioResults = scenarioResults;
  return Object.keys(meta).length > 0 ? (meta as AuditMeta) : undefined;
};

/** Per-sync file cache so we read each implementation file once. */
type FileCache = Map<string, readonly string[] | null>;

/**
 * Resolve a `.unspa.json` `file` entry against the repo root and refuse
 * anything that escapes (absolute paths, `..`-walks). `.unspa.json` is
 * LLM-writable, so without containment a prompt-injected model could point
 * the line-healing pass at arbitrary files and surface their contents back
 * to the dashboard as `snippet`. Returns `null` to make the caller short-
 * circuit cleanly.
 */
const resolveIndexFile = (repoRoot: string, file: string): string | null => {
  if (typeof file !== 'string' || file.length === 0) return null;
  if (isAbsolute(file)) return null;
  const root = resolve(repoRoot);
  const abs = resolve(root, file);
  const rel = relative(root, abs);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel) || rel.split(sep).includes('..')) {
    return null;
  }
  return abs;
};

const readLinesCached = (
  cache: FileCache,
  repoRoot: string,
  file: string
): readonly string[] | null => {
  const abs = resolveIndexFile(repoRoot, file);
  if (!abs) return null;
  const cached = cache.get(abs);
  if (cached !== undefined) return cached;
  try {
    const lines = readFileSync(abs, 'utf8').split(/\r?\n/);
    cache.set(abs, lines);
    return lines;
  } catch {
    cache.set(abs, null);
    return null;
  }
};

const normalizeForMatch = (s: string): string => s.replace(/\s+/g, ' ').trim();

/**
 * Locate the line that still carries the audited signature, using progressively
 * looser matches so refactors (line shifts, multi-line reformatting, dropped
 * `let` prefix from class-field migrations) still resolve. Returns 1-based line
 * or `null` if no plausible match exists.
 *
 * `near` is the line the entry names. A signature is rarely unique in its file
 * (two handlers ending in the same `return json({ ok: true })`), so the line
 * named keeps it when it still carries it, and otherwise the occurrence nearest
 * to it wins within the strongest tier that finds any. Taking the first one in
 * the file used to read such an entry stale and heal it onto another handler.
 */
export const findSignatureLine = (
  lines: readonly string[],
  signature: string,
  near?: number
): number | null => {
  const target = normalizeForMatch(signature);
  if (target.length === 0) return null;

  // The line named still carries the whole signature: it has not moved,
  // whatever else in the file looks like it. A short signature is only taken
  // as the whole line, since a few characters appear on many lines.
  if (near !== undefined && near >= 1 && near <= lines.length) {
    const named = normalizeForMatch(lines[near - 1]!);
    if (target.length < 6 ? named === target : named.includes(target)) return near;
  }
  if (target.length < 6) return null;

  const nearest = (matches: readonly number[]): number | null => {
    if (matches.length === 0) return null;
    if (near === undefined) return matches[0]!;
    // Ties go to the earlier line, so the answer never depends on scan order.
    return matches.reduce((best, line) => (Math.abs(line - near) < Math.abs(best - near) ? line : best));
  };
  const tryScan = (needle: string): number | null => {
    if (needle.length < 6) return null;
    const matches: number[] = [];
    for (let i = 0; i < lines.length; i += 1) {
      if (normalizeForMatch(lines[i]!).includes(needle)) matches.push(i + 1);
    }
    return nearest(matches);
  };

  // Tier 1: full normalized signature on a single line.
  const exact = tryScan(target);
  if (exact !== null) return exact;

  // Tier 2: leading 30 chars (catches param-list reformatting / trailing diffs).
  if (target.length >= 18) {
    const head = tryScan(target.slice(0, Math.min(30, target.length)));
    if (head !== null) return head;
  }

  // Tier 3: first identifier (≥ 4 chars) + its trailing operator char.
  // Handles `let foo = ...` → `foo = ...` and multi-line `foo(\n  ...` splits.
  const idMatch = /[a-zA-Z_$][a-zA-Z0-9_$]{3,}\s*[(<=]/.exec(target);
  if (idMatch) return tryScan(idMatch[0]);

  return null;
};

/** ±2 line tolerance. A small edit above the entity doesn't count as stale. */
const FRESH_WINDOW = 2;

export const entryToLocation = (
  entry: IndexEntry,
  repoRoot?: string,
  cache?: FileCache
): TagLocation => {
  const location = locationInRepository(entry, repoRoot, cache);
  // The repository an entry names travels with its place of code (EVO-267).
  return typeof entry.repository === 'string' && entry.repository.trim()
    ? { repository: entry.repository.trim(), ...location }
    : location;
};

const locationInRepository = (
  entry: IndexEntry,
  repoRoot?: string,
  cache?: FileCache
): TagLocation => {
  const indexedLine = entry.line > 0 ? entry.line : undefined;
  // With no checkout, the entry's signature (one real line captured at seed
  // time) is the only code evidence available; an entry without one has none,
  // and the dashboard must say so rather than imply the mapping was checked.
  const noFileFallback = (): TagLocation => ({
    file: entry.file,
    ...(indexedLine !== undefined ? { line: indexedLine } : {}),
    ...(entry.signature ? { snippet: entry.signature } : { unverified: true })
  });
  if (!repoRoot || !cache) return noFileFallback();

  const lines = readLinesCached(cache, repoRoot, entry.file);
  if (!lines) return noFileFallback();

  // No signature → can't detect staleness; just show slice at indexed line.
  if (!entry.signature) {
    const snippet = indexedLine !== undefined ? sliceAround(lines, indexedLine) : undefined;
    return {
      file: entry.file,
      ...(indexedLine !== undefined ? { line: indexedLine } : {}),
      ...(snippet ? { snippet } : {})
    };
  }

  const foundLine = findSignatureLine(lines, entry.signature, indexedLine);
  const fresh =
    indexedLine !== undefined &&
    foundLine !== null &&
    Math.abs(foundLine - indexedLine) <= FRESH_WINDOW;

  if (fresh) {
    const snippet = sliceAround(lines, indexedLine!);
    return {
      file: entry.file,
      line: indexedLine!,
      ...(snippet ? { snippet } : {})
    };
  }

  // Stale + auto-heal hit: show real code at the new line.
  if (foundLine !== null) {
    const snippet = sliceAround(lines, foundLine);
    return {
      file: entry.file,
      ...(indexedLine !== undefined ? { line: indexedLine } : {}),
      stale: true,
      suggestedLine: foundLine,
      ...(snippet ? { snippet } : {})
    };
  }

  // Stale + can't heal: show indexed slice (likely junk) and flag it.
  const snippet =
    (indexedLine !== undefined ? sliceAround(lines, indexedLine) : undefined) ?? entry.signature;
  return {
    file: entry.file,
    ...(indexedLine !== undefined ? { line: indexedLine } : {}),
    stale: true,
    ...(snippet ? { snippet } : {})
  };
};

/**
 * Resolve where a child entity (event, rule, invariant, transition, state,
 * surface_rule, surface_invariant) lives in code. The child must have its
 * own `.unspa.json` entry. We never fall back to the parent's line, since
 * a child sharing the parent's signature is misleading (the snippet would
 * describe the parent, not the child). When no dedicated entry exists the
 * child is reported as missing so the LLM is forced to locate it on the
 * next audit pass.
 */
const resolveChildLocation = (
  key: string,
  index: BehavioralIndex,
  repoRoot?: string,
  cache?: FileCache
): TagLocation | null => {
  const child = index[key];
  if (!child || child.status === 'missing') return null;
  return entryToLocation(child, repoRoot, cache);
};

export type HealedEntry = {
  readonly key: string;
  readonly file: string;
  readonly previousLine: number;
  readonly line: number;
};

export type OrphanKeyReport = {
  readonly key: string;
  readonly hint: string;
  /**
   * For a `state:<path>` key whose path was renamed: the current key(s) to
   * migrate the entry to. Several only when a shared path was renamed
   * differently in several features.
   */
  readonly renamedTo?: readonly string[];
};

/**
 * Types whose id portion of the index key must be the entity's spec id
 * (8-char hex; or a 36-char legacy UUID for snapshots minted pre-0.1.x).
 * Slugs / kebab-case names are NOT accepted - the spec never mints them.
 * Used by `findOrphanKeys` to detect "looks like a slug" mistakes and
 * surface a targeted hint instead of a generic "not found".
 */
const ID_KEYED_TYPES = new Set([
  'action',
  'surface',
  'rule',
  'invariant',
  'transition',
  'surface_rule',
  'surface_invariant',
  'entity',
  'criterion',
  'exposure'
]);
const HEX_ID_RE = /^[a-f0-9]{8}$|^[a-f0-9-]{36}$/i;

/**
 * Every `.unspa.json` key the spec can legitimately mint for these features:
 * the universe `findOrphanKeys` validates against. Deliberately WIDER than
 * the set the per-action/per-surface coverage reports consume, because the
 * documented index contract (and `detectDrift`'s resolver) also accepts
 * `entity:<id>`, feature-level `invariant:<id>`, surface-declared
 * `transition:<id>`, and declared-but-not-yet-emitted `event:<name>`.
 * Flagging those as orphans would punish users for following the docs.
 */
export const buildKeyOwners = (features: readonly Feature[]): Map<string, string[]> => {
  const owners = new Map<string, string[]>();
  for (const exp of features) {
    const featureId = String(exp.id);
    const own = (key: string) => {
      const list = owners.get(key);
      if (!list) owners.set(key, [featureId]);
      else if (!list.includes(featureId)) list.push(featureId);
    };
    for (const inv of exp.featureInvariants ?? []) own(`invariant:${String(inv.id)}`);
    for (const ev of exp.events ?? []) own(`event:${String(ev.name)}`);
    for (const entity of exp.entities ?? []) own(`entity:${String(entity.id)}`);
    // What verifies an acceptance criterion is mapped like code, under
    // `criterion:<id>`. Such an entry feeds the `criteria` block of the sync and
    // drift; it never produces an action or surface implementation report.
    for (const criterion of exp.acceptanceCriteria ?? []) {
      own(`criterion:${String(criterion.id)}`);
    }
    for (const surface of exp.surfaces) {
      own(`surface:${String(surface.id)}`);
      for (const sd of surface.stateDefinitions) own(`state:${String(sd.path)}`);
      for (const r of surface.rules) own(`surface_rule:${String(r.id)}`);
      for (const inv of surface.invariants) own(`surface_invariant:${String(inv.id)}`);
      for (const t of surface.transitions) own(`transition:${String(t.id)}`);
      for (const action of surface.actions) {
        own(`action:${String(action.id)}`);
        for (const ev of action.emittedEvents) own(`event:${String(ev)}`);
        for (const r of action.rules) own(`rule:${String(r.id)}`);
        for (const inv of action.invariants) own(`invariant:${String(inv.id)}`);
        for (const t of action.transitions) own(`transition:${String(t.id)}`);
        // What serves an exposure (a route handler, an MCP tool) is mapped like code.
        for (const e of action.exposures ?? []) own(`exposure:${String(e.id)}`);
      }
    }
  }
  return owners;
};

export const buildExpectedIndexKeys = (features: readonly Feature[]): Set<string> =>
  new Set(buildKeyOwners(features).keys());

export type SharedKey = {
  readonly key: string;
  readonly featureIds: readonly string[];
  readonly hint: string;
};

/**
 * Index keys that SEVERAL features declare.
 *
 * The index is a flat map and a key carries an id or a path, not the feature it
 * belongs to. Ids are minted unique, but a state path is not: `session.role`
 * declared in fourteen features is ONE key. An author seeding feature by feature
 * merges the results into one object, the last write wins, and nothing complains:
 * every surviving key still resolves, so orphans stay empty and gaps read clean
 * while the entry names a single file for an entity that lives in many.
 *
 * Reported, never fatal: sharing a state path across features is legitimate
 * modelling, and the collision is the index format's limit, not the author's
 * mistake. `ok` is deliberately left alone.
 */
export const findSharedKeys = (
  index: Readonly<Record<string, unknown>>,
  features: readonly Feature[]
): SharedKey[] => {
  const shared: SharedKey[] = [];
  for (const [key, featureIds] of buildKeyOwners(features)) {
    if (featureIds.length < 2 || !(key in index)) continue;
    shared.push({
      key,
      featureIds,
      hint: `${featureIds.length} features declare this key, and the index holds ONE entry for it: its file and line describe whichever feature was seeded last. Coverage and drift for the others resolve to that same location.`
    });
  }
  return shared;
};

const CRITERION_FORMS =
  'A `criterion` key takes either the 8-char hex id of a criterion declared in the ' +
  'behaviour model, or `ac-leaf-<id>` for one carried by a feature: the features ' +
  'section reports that id bare, so prefix it. ' +
  '`get_feature(verbose:true)` lists the first, `get_section(features)` the second.';

/**
 * Why a `criterion:` key resolves nowhere, in the case it is in. The id may be
 * the bare or short form of a criterion a feature carries (then the exact key
 * is named), or a well-formed id no criterion of the project holds any more:
 * then the criterion was removed, and telling the caller to fix the form sends
 * them after a key that does not exist.
 */
const criterionOrphanHint = (idPart: string, expectedKeys: ReadonlySet<string>): string => {
  const bare = idPart.startsWith('ac-leaf-') ? idPart.slice('ac-leaf-'.length) : idPart;
  const carried = bare.length > 0
    ? [...expectedKeys].filter(
        (k) => k.startsWith('criterion:ac-leaf-') && k.slice('criterion:ac-leaf-'.length).startsWith(bare)
      )
    : [];
  if (carried.length === 1) {
    return `This is the criterion a feature carries under \`${carried[0]}\`: move the entry to that key, keeping its file, line and verification.`;
  }
  if (carried.length > 1) {
    return `Several criteria carried by features start with \`${bare}\`: ${carried.map((k) => `\`${k}\``).join(', ')}. Move the entry to the one it verifies, written whole.`;
  }
  const wellFormed = /^[a-f0-9]{8}$/i.test(idPart) || /^ac-leaf-.+$/.test(idPart);
  if (wellFormed) {
    return (
      `No acceptance criterion of this project has the id \`${idPart}\`: it was removed (or replaced), ` +
      'or it belongs to a feature outside this project. Remove the entry, or move it to the criterion ' +
      `that replaced it. ${CRITERION_FORMS}`
    );
  }
  return `Got \`${idPart}\`. ${CRITERION_FORMS}`;
};

/**
 * Compare the user's `.unspa.json` keys against every key the spec actually
 * expects, and return entries that point at nothing. Without this report
 * a typo'd or wrong-format key (e.g. `action:add-to-cart` when the spec
 * mints hex ids like `action:a1b2c3d4`) silently does nothing - the entry
 * sits in the file, sync skips it, and the dashboard shows zero coverage
 * with no diagnostic.
 */
export const findOrphanKeys = (
  index: BehavioralIndex,
  expectedKeys: ReadonlySet<string>,
  renamedStates: ReadonlyMap<string, readonly string[]> = new Map()
): OrphanKeyReport[] => {
  const out: OrphanKeyReport[] = [];
  for (const key of Object.keys(index)) {
    if (expectedKeys.has(key)) continue;
    const colon = key.indexOf(':');
    if (colon < 0) {
      out.push({
        key,
        hint: 'Key must be `<entityType>:<id-or-name-or-path>`. Got no `:` separator.'
      });
      continue;
    }
    const type = key.slice(0, colon);
    const idPart = key.slice(colon + 1);
    // A criterion carried by a FEATURE is keyed `ac-leaf-<its id>`, and the id it
    // carries is whatever the features section minted, not a hex. Telling such a
    // caller that criterion keys are 8-char hex sends them hunting for an id that
    // does not exist, which is worse than saying nothing: the form they used was
    // nearly right and the hint denied it.
    if (type === 'criterion') {
      out.push({ key, hint: criterionOrphanHint(idPart, expectedKeys) });
      continue;
    }
    if (ID_KEYED_TYPES.has(type) && !HEX_ID_RE.test(idPart)) {
      out.push({
        key,
        hint:
          `\`${type}\` keys must use the spec entity's id (8-char hex). ` +
          `Got \`${idPart}\` - looks like a slug or name. ` +
          'Call `get_behavioral_index` or `get_feature(verbose:true)` to find the right id.'
      });
      continue;
    }
    // A state path the spec renamed: say where it went, so the caller moves
    // the entry instead of deleting it or hunting for the new path by hand.
    const renamedTo = type === 'state' ? renamedStates.get(key) : undefined;
    if (renamedTo && renamedTo.length > 0) {
      out.push({
        key,
        hint:
          `State renamed to ${renamedTo.map((k) => `\`${k}\``).join(' or ')}: ` +
          'move this entry to that key, keeping its file and line.',
        renamedTo
      });
      continue;
    }
    // No recorded rename (made before the history existed, or not kept by the
    // host): name the current paths that look like it, as a guess to check.
    const closest = type === 'state' ? closestStateKeys(key, expectedKeys) : [];
    out.push({
      key,
      hint:
        'Key not found in any feature spec. Possible causes: spec entity removed, ' +
        'typo in id/name/path, or wrong key format.' +
        (closest.length > 0
          ? ` If the state was renamed, the closest current paths are ${closest
              .map((k) => `\`${k}\``)
              .join(', ')}.`
          : '')
    });
  }
  return out;
};

/**
 * Walk the index and rewrite every entry whose audited signature still
 * exists in the file but at a different line. Saves the caller from having
 * to hand-edit `.unspa.json` after every refactor that shifts line
 * numbers. Returns the list of healed entries plus a fresh index; the
 * caller is responsible for persisting the new index back to disk.
 */
export const healIndexLines = (
  index: BehavioralIndex,
  repoRoot: string,
  cache: FileCache
): { healed: readonly HealedEntry[]; nextIndex: BehavioralIndex } => {
  const healed: HealedEntry[] = [];
  const nextIndex: BehavioralIndex = { ...index };
  for (const [key, entry] of Object.entries(index)) {
    if (!entry || entry.status === 'missing') continue;
    if (!entry.signature || !entry.line || entry.line <= 0) continue;
    const lines = readLinesCached(cache, repoRoot, entry.file);
    if (!lines) continue;
    const foundLine = findSignatureLine(lines, entry.signature, entry.line);
    if (foundLine === null) continue;
    if (Math.abs(foundLine - entry.line) <= FRESH_WINDOW) continue;
    nextIndex[key] = { ...entry, line: foundLine };
    healed.push({ key, file: entry.file, previousLine: entry.line, line: foundLine });
  }
  return { healed, nextIndex };
};

const entityTypeSchema = z.enum([
  'action',
  'event',
  'rule',
  'invariant',
  'transition',
  'state',
  'data',
  'surface_rule',
  'surface_invariant'
]);

/**
 * Everything one report call can draw evidence from: the linked checkout
 * (sliced at the claimed line) and the source spans recorded during adoption
 * (already resolved to their code files). Built once per call; `readLines`
 * is null on hosts that run the server without access to the checkout.
 */
type ReportEvidence = {
  readonly byKey: ReadonlyMap<string, readonly SpanEvidence[]>;
  readonly readLines: ((file: string) => readonly string[] | null) | null;
};

const buildReportEvidence = async (
  deps: Pick<ToolDeps, 'provenanceRepo' | 'sourceRepo' | 'repoContext'>,
  feature: Feature | null | undefined
): Promise<ReportEvidence> => {
  const root = deps.repoContext?.linkPath ? dirname(deps.repoContext.linkPath) : null;
  const cache: FileCache = new Map();
  const readLines = root
    ? (file: string): readonly string[] | null => readLinesCached(cache, root, file)
    : null;
  if (!feature) return { byKey: new Map(), readLines };
  const provenance = await deps.provenanceRepo.get(feature.id);
  if (!provenance || provenance.spans.length === 0) return { byKey: new Map(), readLines };
  const sources = new Map<string, AdoptionSourceMeta>();
  for (const span of provenance.spans) {
    if (!span.sourceId || sources.has(span.sourceId)) continue;
    const source = await deps.sourceRepo.find(span.sourceId);
    if (source) sources.set(span.sourceId, { kind: source.kind, name: source.name });
  }
  return { byKey: buildSpanEvidenceMap(feature, provenance.spans, sources), readLines };
};

/** Run the evidence pass over one reported entity's locations. */
const enrichReportedLocations = (
  entityType: string,
  entityId: string,
  locations: readonly TagLocation[],
  evidence: ReportEvidence
): readonly TagLocation[] =>
  locations.map((loc) =>
    enrichLocation(loc, evidence.byKey.get(`${entityType}:${entityId}`) ?? [], evidence.readLines)
  );

/** Extra tags trace no spec entity, so spans can't back them; disk slices can. */
const enrichExtraTags = (
  extraTags: readonly ExtraTag[] | undefined,
  evidence: ReportEvidence
): readonly ExtraTag[] | undefined =>
  extraTags?.map((t) => ({
    ...t,
    locations: t.locations.map((loc) => enrichLocation(loc, [], evidence.readLines))
  }));

const tagLocationSchema = z.object({
  file: z.string().min(1),
  line: z.number().int().nonnegative().optional(),
  snippet: z.string().optional(),
  stale: z.boolean().optional(),
  suggestedLine: z.number().int().positive().optional()
});

const foundEntitySchema = z.object({
  entityType: entityTypeSchema,
  entityId: z.string().min(1),
  locations: z.array(tagLocationSchema),
  capturedFields: z.unknown().optional()
});

const extraTagSchema = z.object({
  tag: z.string().min(1),
  locations: z.array(tagLocationSchema)
});

export const registerImplementationStatusTools = (deps: ToolDeps): void => {
  const {
    server,
    repo,
    projectRepo,
    reportImplementationStatus,
    recordCriteriaEvidence,
    getImplementationStatus,
    repoContext
  } = deps;

  server.registerTool(
    'report_implementation_status',
    {
      description:
        'Sync one action or surface worth of implementation data from the behavioral index into the dashboard. Pass `actionId` for action-scoped reports (action + events + rules + invariants + transitions) OR `surfaceId` for surface-scoped reports (states + data + surface_rules + surface_invariants). `foundEntities[]` is the entities you resolved. Each with file + line + snippet AND optional `capturedFields` (real values from the implementation for spec-vs-code diff). EVIDENCE: always pass the exact code at each location as `snippet`; the server completes missing snippets itself when it can (slicing the linked checkout at the line, or reusing the source spans recorded during adoption), and any location left with no code evidence is stored and displayed as `unverified` - a claim, not a verification. Adopting an existing codebase? Prefer attach_source_file kind:"code" + record_element_span + seed_index_from_analysis + sync_from_index, which makes evidence automatic. `entityId` is the 8-char hex id from `get_implementation_gaps` / `get_feature(verbose:true)`, except: `state` entities accept either the dotted path (e.g. `cart.itemCount`) or the hex id, and `event` entities use the event\'s literal name string. Missing entities are inferred (expected − found). Any reported entity whose id doesn\'t match the spec lands in `rejectedEntities` with a reason - `ok:false` when any are present so wrong-format ids cannot pass silently.',
      inputSchema: {
        featureId: z.string(),
        actionId: z.string().optional(),
        surfaceId: z.string().optional(),
        foundEntities: z.array(foundEntitySchema),
        extraTags: z.array(extraTagSchema).optional()
      }
    },
    async (input) => {
      try {
        if (input.actionId && input.surfaceId)
          return errorText('Pass exactly one of actionId or surfaceId, not both');
        if (!input.actionId && !input.surfaceId)
          return errorText('report_implementation_status requires actionId or surfaceId');

        const featureId = await expandFeatureId(repo, input.featureId);
        const exp = await repo.get(asFeatureId(featureId));
        if (input.actionId && exp) {
          input.actionId = expandIdInFeature(exp, input.actionId, 'actionId');
        }
        if (input.surfaceId && exp) {
          input.surfaceId = expandIdInFeature(exp, input.surfaceId, 'surfaceId');
        }

        const indexKey = input.actionId
          ? `action:${input.actionId}`
          : `surface:${input.surfaceId}`;
        const auditMeta = readAuditMeta(repoContext, indexKey);
        const evidence = await buildReportEvidence(deps, exp);
        const result = await reportImplementationStatus({
          featureId: asFeatureId(featureId),
          actionId: input.actionId ? asActionId(input.actionId) : undefined,
          surfaceId: input.surfaceId ? asSurfaceId(input.surfaceId) : undefined,
          foundEntities: input.foundEntities.map((f) => ({
            entityType: f.entityType as EntityType,
            entityId: f.entityId,
            locations: enrichReportedLocations(
              f.entityType,
              f.entityId,
              f.locations as readonly TagLocation[],
              evidence
            ),
            ...(f.capturedFields !== undefined ? { capturedFields: f.capturedFields } : {})
          })),
          extraTags: enrichExtraTags(input.extraTags, evidence),
          ...(auditMeta !== undefined ? { auditMeta } : {})
        });
        return text(
          trackTokens('report_implementation_status', {
            // ok is false when any reported entity was rejected - the caller
            // should not silently pass over wrong-format ids.
            ok: result.rejectedEntities.length === 0,
            featureId: result.featureId,
            revision: result.revision,
            updatedAt: result.updatedAt,
            scope: result.scope,
            slug: result.slug,
            missingEntities: result.missingEntities,
            foundEntities: result.foundEntities,
            rejectedEntities: result.rejectedEntities
          })
        );
      } catch (e) {
        if (e instanceof FeatureNotFoundForReportError) return errorText(e.message);
        if (e instanceof ActionNotFoundForReportError) return errorText(e.message);
        if (e instanceof SurfaceNotFoundForReportError) return errorText(e.message);
        return errorText(`report_implementation_status failed: ${(e as Error).message}`);
      }
    }
  );

  server.registerTool(
    'report_implementation_status_batch',
    {
      description:
        'Sync the full behavioral index into the dashboard in one call. Use after writing (or updating) .unspa.json with the behavioral index. Post one report per action and per surface. Preferred over the single-entity variant for whole-feature syncs. Each item in `reports` carries its own `actionId` xor `surfaceId`. EVIDENCE: always pass the exact code at each location as `snippet`; the server completes missing snippets itself when it can (slicing the linked checkout at the line, or reusing the source spans recorded during adoption), and any location left with no code evidence is stored and displayed as `unverified` - a claim, not a verification. Returns one slim ack per item; per-item failures are reported in-place without aborting the batch. Each ack carries `rejectedCount` + `rejected[]` listing reported entities whose ids didn\'t match the spec (with a per-entry reason), and `ok:false` whenever rejections are present - wrong-format ids cannot pass silently. For state entities the report tool accepts either the path or the hex id; for event entities it accepts the literal event name.',
      inputSchema: {
        featureId: z.string(),
        reports: z
          .array(
            z.object({
              actionId: z.string().optional(),
              surfaceId: z.string().optional(),
              foundEntities: z.array(foundEntitySchema),
              extraTags: z.array(extraTagSchema).optional()
            })
          )
          .min(1)
      }
    },
    async (input) => {
      const expandedFeatureId = await expandFeatureId(repo, input.featureId);
      const featureId = asFeatureId(expandedFeatureId);
      const exp = await repo.get(featureId);
      const evidence = await buildReportEvidence(deps, exp);
      const acks: unknown[] = [];

      for (let i = 0; i < input.reports.length; i += 1) {
        const r = input.reports[i]!;
        try {
          if (r.actionId && r.surfaceId) {
            acks.push({ ok: false, index: i, error: 'Pass exactly one of actionId or surfaceId, not both' });
            continue;
          }
          if (!r.actionId && !r.surfaceId) {
            acks.push({ ok: false, index: i, error: 'Each report needs actionId or surfaceId' });
            continue;
          }

          if (r.actionId && exp) r.actionId = expandIdInFeature(exp, r.actionId, 'actionId');
          if (r.surfaceId && exp) r.surfaceId = expandIdInFeature(exp, r.surfaceId, 'surfaceId');

          const batchIndexKey = r.actionId
            ? `action:${r.actionId}`
            : `surface:${r.surfaceId}`;
          const batchAuditMeta = readAuditMeta(repoContext, batchIndexKey);
          const result = await reportImplementationStatus({
            featureId,
            actionId: r.actionId ? asActionId(r.actionId) : undefined,
            surfaceId: r.surfaceId ? asSurfaceId(r.surfaceId) : undefined,
            foundEntities: r.foundEntities.map((f) => ({
              entityType: f.entityType as EntityType,
              entityId: f.entityId,
              locations: enrichReportedLocations(
                f.entityType,
                f.entityId,
                f.locations as readonly TagLocation[],
                evidence
              ),
              ...(f.capturedFields !== undefined ? { capturedFields: f.capturedFields } : {})
            })),
            extraTags: enrichExtraTags(r.extraTags, evidence),
            ...(batchAuditMeta !== undefined ? { auditMeta: batchAuditMeta } : {})
          });
          acks.push({
            // ok is false when any reported entity was rejected. Caller can
            // inspect `rejected[]` to see which ids were wrong format.
            ok: result.rejectedEntities.length === 0,
            index: i,
            revision: result.revision,
            updatedAt: result.updatedAt,
            scope: result.scope,
            slug: result.slug,
            missingCount: result.missingEntities.length,
            foundCount: result.foundEntities.length,
            rejectedCount: result.rejectedEntities.length,
            rejected: result.rejectedEntities
          });
        } catch (e) {
          if (
            e instanceof FeatureNotFoundForReportError ||
            e instanceof ActionNotFoundForReportError ||
            e instanceof SurfaceNotFoundForReportError
          ) {
            acks.push({ ok: false, index: i, error: e.message });
            continue;
          }
          acks.push({ ok: false, index: i, error: (e as Error).message });
        }
      }

      const successes = acks.filter((a) => (a as { ok: boolean }).ok).length;
      return text(
        trackTokens('report_implementation_status_batch', {
          ok: successes === acks.length,
          featureId,
          batchSize: acks.length,
          successes,
          failures: acks.length - successes,
          acks
        })
      );
    }
  );

  server.registerTool(
    'get_implementation_status',
    {
      description:
        'Read the implementation-status sidecar for a feature. Optionally filter to one action or surface. Returns null when nothing has been reported yet. Useful before editing/extending an implementation: "what entities are already tagged, where in the repo do they live, and what real code was captured there?". An action report carries `auditMeta.verifiedAt` when its index entry was proven against the code (every scenario of the action passed in a real run, stamped by `unspa coverage ingest`); absent means claimed, not proven. `auditMeta.scenarioResults`, when the index entry carried it, keeps the last result of each scenario of the action: { passed, at, revision?, dirty? } by scenario id. The WHOLE-FEATURE read (no actionId, no surfaceId) also answers the evidence sync_from_index kept, judged against the spec as it is now: `criteria: [{ criterionId, title, standing, key, indexed, state, stale, file?, line?, verification?, specVersion?, syncedAt? }]` lists EVERY acceptance criterion of the feature, where `state` is verified (last recorded run passed) | failing (it failed) | unverified (a record, no run to read) | none (no record, `indexed` false), and `stale` is true when the criterion (wording, status or relations) changed after the `specVersion` its check was written against, the same comparison get_drift makes; `orphanedCriteria` counts kept records whose criterion no longer exists, which are left out of `criteria`; `verified: { actions, total }` counts action reports carrying verifiedAt over actions that have a report. With nothing reported yet the whole-feature answer is still { status: null } plus those three blocks. Evidence only: none of it feeds maturity or a verdict. Every report is read against the spec as it is NOW, the stored record left as the sync wrote it: a report of an action or surface the spec no longer has is left out and named in `orphanedReports: { actions, surfaces }` (absent when there is none), a child declared since the sync reads missing, and one the spec removed since drops out of expected and found. A DISABLED element keeps its entries and reads disabled, never missing: the row of a disabled action (every row of a disabled feature) carries `disabled: { by, at, reason }`, and a disabled child the code does not hold moves from `missingEntities` to `disabledEntities`.',
      inputSchema: {
        featureId: z.string(),
        actionId: z.string().optional(),
        surfaceId: z.string().optional()
      }
    },
    async ({ featureId, actionId, surfaceId }) => {
      let exp: Feature | null;
      try {
        featureId = await expandFeatureId(repo, featureId);
        exp = await repo.get(asFeatureId(featureId));
        if (actionId && exp) actionId = expandIdInFeature(exp, actionId, 'actionId');
        if (surfaceId && exp) surfaceId = expandIdInFeature(exp, surfaceId, 'surfaceId');
      } catch (e) {
        return errorText((e as Error).message);
      }
      const stored = await getImplementationStatus(asFeatureId(featureId));
      // The stored reports are read against the feature as it is now, and left
      // as the sync wrote them: a report of an action or surface the spec no
      // longer has is counted apart (`orphanedReports`), a child declared since
      // reads missing, one removed since drops out. A disabled element then
      // reads disabled, never missing.
      const status = stored && exp ? readStatusDisabled(exp, readStatusAgainstSpec(exp, stored)) : stored;
      // The evidence blocks belong to the whole-feature read only. They are laid
      // against the feature as it is NOW, so a record whose criterion is gone is
      // counted and left out, and a criterion no sync ever named still has a row.
      const evidenceBlocks = () => ({
        ...(exp
          ? criteriaEvidenceReport(exp, status)
          : { criteria: [], orphanedCriteria: status?.criteria?.length ?? 0 }),
        verified: verifiedActionsOf(status)
      });
      if (!status) {
        return text(
          trackTokens(
            'get_implementation_status',
            actionId || surfaceId || !exp ? { status: null } : { status: null, ...evidenceBlocks() }
          )
        );
      }
      if (actionId) {
        const cap = status.actions.find((c) => c.actionId === actionId);
        return text(
          trackTokens('get_implementation_status', {
            featureId: status.featureId,
            revision: status.revision,
            updatedAt: status.updatedAt,
            action: cap ?? null
          })
        );
      }
      if (surfaceId) {
        const surf = status.surfaces.find((s) => s.surfaceId === surfaceId);
        return text(
          trackTokens('get_implementation_status', {
            featureId: status.featureId,
            revision: status.revision,
            updatedAt: status.updatedAt,
            surface: surf ?? null
          })
        );
      }
      return text(trackTokens('get_implementation_status', { ...status, ...evidenceBlocks() }));
    }
  );

  server.registerTool(
    'sync_from_index',
    {
      description:
        'Read the behavioral index and push a full implementation-status report for every action and surface in one call. The index comes from .unspa.json by default; pass `index` + `projectId` to sync an index the caller holds instead (for hosts that run this server without access to the checkout — line-healing and disk snippets are then skipped, since both need the real files; each entry\'s `signature` becomes its code evidence, and an entry with no signature lands as `unverified` in the dashboard, so seed entries via seed_index_from_analysis or copy the real code line into `signature` yourself). No UUIDs or get_feature(verbose:true) needed. Every entity must have its own index entry: an action/surface entry only contributes the top-level row, and each child (event:<name>, rule:<id>, invariant:<id>, transition:<id>, state:<path>, surface_rule:<id>, surface_invariant:<id>) must be indexed separately at the exact line where it lives in code. Children without their own entry are reported missing. There is no fallback to the parent\'s location, because the parent snippet does not describe the child. Ids are the 8-char hex values the spec mints (read them via `get_feature(verbose:true)` or `get_behavioral_index`) - slug-like keys (e.g. `action:add-to-cart`) are not accepted. auditMeta is attached automatically from the index entry fields (auditedAt, gitCommit, kind, etc.), and the `verifiedAt` of an action entry (stamped by `unspa coverage ingest` when every scenario of the action passed against the real code) travels with it: the action report keeps it as `auditMeta.verifiedAt`, and an entry synced later WITHOUT it clears it. The last result of each scenario (`scenarioResults: { <scenarioId>: { passed, at, revision?, dirty? } }`, written next to it by the results ingestion) travels the same way, as `auditMeta.scenarioResults`, so a reader tells a scenario that failed from one nothing ran; a malformed result is dropped. The `verified` block of the answer counts both: { actions (action reports of this sync that carry verifiedAt), cleared (actions that held one before this sync and no longer do) }. Each location gets a 3-line code slice (line ±1) read from disk as its snippet. Before sync runs, every entry is auto-healed: if the audited signature still exists in the file but at a different line, the index is rewritten in place and persisted back to disk. The response includes a `healed` block listing every entry that moved. The `stale` block lists entries whose signature could not be located at all (need a manual re-audit). The `shared` block lists keys that SEVERAL features declare (a state path is not unique across features): the index holds one entry per key, so its file and line describe whichever feature was seeded last, and coverage and drift for the others resolve to that same location. Reported, never fatal, and it does not affect `ok`. The `incomplete` block lists each action or surface entry of the index (any status but missing) that came without some of the children the spec declares under it: { key, featureId, missing: [child keys] }. Those children are reported missing, so the coverage of that action or surface drops; send them with their parent. Never fatal, and it does not affect `ok`. The `orphans` block lists any keys in .unspa.json that do not correspond to a spec entity (typo, removed entity, or wrong key format) - each orphan carries a `hint` pointing at the likely fix. A `criterion:<id>` key maps what VERIFIES an acceptance criterion (a test, a script, a manual check) and may carry `verification: { kind: unit|integration|e2e|visual|measurement|manual, command?, files?, artifacts?, lastResult?: { passed, at, summary?, revision? } }`. Criterion entries produce NO action or surface report and change neither `synced` nor `skipped`; they feed the `criteria` block: { total, indexed, verified (lastResult.passed true), failing (lastResult.passed false), unverified (indexed, no lastResult), entries: [{ key, criterionId, title, standing, indexed, file?, verification? }], malformed[] }, where `standing` is the computed one-liner (active | superseded by <ids> | draft | ...). A malformed verification block is listed in `criteria.malformed` and never rejects the sync. The block is recomputed from the index on every call. What it says is also KEPT with the status record of each feature, one record per criterion the index names: { criterionId, key, status, file?, line?, signature?, verification?, specVersion?, syncedAt }. A criterion the index does not name keeps the record it had (the partial-index rule action reports follow), an entry with status `missing` removes it, and get_implementation_status reads the records back against the current spec. If a record could not be written, `criteriaNotKept` lists it and `ok` is false. None of this ever affects maturity or any verification score. `ok` is true only when sync succeeded AND no orphans were found. Call this after writing or updating .unspa.json to sync the dashboard.',
      inputSchema: { ...inlineIndexSchema }
    },
    async ({ index: inlineIndex, projectId: inlineProjectId }) => {
      const source = resolveIndexSource(repoContext, {
        index: inlineIndex,
        projectId: inlineProjectId
      });
      if (isIndexSourceError(source)) return errorText(source.error);

      if (!source.projectId) {
        return errorText('.unspa.json is missing projectId. Run `unspa link` first.');
      }

      const project = await projectRepo.get(asProjectId(source.projectId));
      if (!project) return errorText(`Project ${source.projectId} not found`);

      // Walk every feature that belongs to the linked project. The index is
      // a flat keyed map (action:<id>, surface:<id>, ...) - ids are UUIDs
      // unique system-wide, so a single index covers all the project's
      // features without per-feature partitioning.
      const features: Feature[] = [];
      for (const fid of project.featureIds) {
        const f = await repo.get(asFeatureId(String(fid)));
        if (f) features.push(f);
      }
      if (features.length === 0) {
        return errorText(`Project ${source.projectId} has no features. Add one via add_feature_to_project.`);
      }

      // `undefined`, not null: every location helper already treats an absent
      // repo root as "no snippet, no staleness check" (see entryToLocation).
      const repoRoot = source.repoRoot ?? undefined;
      const fileCache: FileCache = new Map();

      // Auto-heal: rewrite drifted line numbers in-memory, then persist the
      // updated index back to disk before the staleness check below runs.
      // That way callers don't have to hand-edit `.unspa.json` after every
      // refactor that shifts lines. Healed entries are surfaced in the
      // response so the caller can audit what changed.
      //
      // Skipped entirely for an inline index: healing re-reads the source files
      // to relocate a moved signature, and there is no checkout to read. The
      // caller owns its own index file and heals on its side.
      const { healed, nextIndex } =
        repoRoot === undefined
          ? { healed: [] as ReturnType<typeof healIndexLines>['healed'], nextIndex: source.index }
          : healIndexLines(source.index, repoRoot, fileCache);
      const index: BehavioralIndex = nextIndex;
      if (healed.length > 0 && repoContext?.linkPath) {
        try {
          const rawLink = JSON.parse(readFileSync(repoContext.linkPath, 'utf8')) as RepoLink;
          writeRepoLink(repoContext.linkPath, { ...rawLink, index } as RepoLink);
        } catch {
          // Persistence is best-effort. Next sync will heal again from the
          // same signatures if the write was blocked (e.g. EPERM on Windows
          // when another process holds the file open).
        }
      }
      /** Per-call drift tally. Surfaced in the ack so re-audit prompts are obvious. */
      const staleEntries: { key: string; file: string; line: number; suggestedLine?: number }[] = [];
      // A key several parents declare (an event two actions emit, a state path
      // several surfaces share) is ONE entry, located once per parent: listed once.
      const staleKeys = new Set<string>();
      const recordStale = (loc: TagLocation, key: string): void => {
        if (loc.stale && !staleKeys.has(key)) {
          staleKeys.add(key);
          staleEntries.push({
            key,
            file: loc.file,
            line: loc.line ?? 0,
            ...(loc.suggestedLine !== undefined ? { suggestedLine: loc.suggestedLine } : {})
          });
        }
      };
      const acks: unknown[] = [];
      // Proof against the code, as this sync carried it: how many action reports
      // now hold a `verifiedAt`, and how many held one before and lost it because
      // their entry came back without the stamp.
      let verifiedActions = 0;
      let clearedActions = 0;
      const criteriaNotKept: { featureId: string; error: string }[] = [];

      // Build the universe of keys the spec expects to find in the index.
      // Used after the loop to detect orphan entries in `.unspa.json` -
      // keys the user wrote that don't correspond to any spec entity.
      const expectedKeys = buildExpectedIndexKeys(features);

      // An action or surface sent without some of the children the spec declares
      // under it: those children are reported missing, so its coverage drops,
      // and the answer says which keys it came without (criterion 1f758e2d).
      const incomplete: { key: string; featureId: string; missing: string[] }[] = [];
      const locate = (childKey: string, absent: string[]): TagLocation | null => {
        const loc = resolveChildLocation(childKey, index, repoRoot, fileCache);
        if (loc) recordStale(loc, childKey);
        else absent.push(childKey);
        return loc;
      };

      for (const exp of features) {
        const featureId = exp.id;
        const before = await getImplementationStatus(featureId);
        const provenBefore = new Set(
          (before?.actions ?? [])
            .filter((a) => Boolean(a.auditMeta?.verifiedAt))
            .map((a) => String(a.actionId))
        );

        // Keep what the index says verifies each criterion of this feature. Only
        // the criteria the index names are touched, and a feature whose criteria
        // it does not name is not written at all. A failure to keep the evidence
        // is reported; it never undoes the reports that follow.
        const kept = criteriaEvidenceFromIndex(exp, index);
        if (kept.evidence.length > 0 || kept.missing.length > 0) {
          try {
            await recordCriteriaEvidence({ featureId, ...kept });
          } catch (e) {
            criteriaNotKept.push({ featureId: String(featureId), error: (e as Error).message });
          }
        }
      for (const surface of exp.surfaces) {
        // ── action-scoped reports ────────────────────────────────
        for (const action of surface.actions) {
          const capKey = `action:${String(action.id)}`;
          const capEntry = index[capKey];
          if (!capEntry) continue;

          const foundEntities: ReportEntityInput[] = [];
          const absent: string[] = [];

          if (capEntry.status !== 'missing') {
            const capLoc = entryToLocation(capEntry, repoRoot, fileCache);
            recordStale(capLoc, capKey);
            foundEntities.push({
              entityType: 'action',
              entityId: String(action.id),
              locations: [capLoc]
            });

            for (const event of action.emittedEvents) {
              const childKey = `event:${String(event)}`;
              const loc = locate(childKey, absent);
              if (loc) {
                foundEntities.push({ entityType: 'event', entityId: String(event), locations: [loc] });
              }
            }
            for (const rule of action.rules) {
              const childKey = `rule:${String(rule.id)}`;
              const loc = locate(childKey, absent);
              if (loc) {
                foundEntities.push({ entityType: 'rule', entityId: String(rule.id), locations: [loc] });
              }
            }
            for (const inv of action.invariants) {
              const childKey = `invariant:${String(inv.id)}`;
              const loc = locate(childKey, absent);
              if (loc) {
                foundEntities.push({ entityType: 'invariant', entityId: String(inv.id), locations: [loc] });
              }
            }
            for (const t of action.transitions) {
              const childKey = `transition:${String(t.id)}`;
              const loc = locate(childKey, absent);
              if (loc) {
                foundEntities.push({ entityType: 'transition', entityId: String(t.id), locations: [loc] });
              }
            }
          }

          if (absent.length > 0) incomplete.push({ key: capKey, featureId: String(featureId), missing: absent });

          const auditMeta = extractAuditMeta(capEntry);
          try {
            const result = await reportImplementationStatus({
              featureId,
              actionId: action.id,
              foundEntities,
              ...(auditMeta !== undefined ? { auditMeta } : {})
            });
            acks.push({
              ok: true,
              scope: 'action',
              slug: result.slug,
              revision: result.revision,
              found: result.foundEntities.length,
              missing: result.missingEntities.length
            });
            if (auditMeta?.verifiedAt) verifiedActions += 1;
            else if (provenBefore.has(String(action.id))) clearedActions += 1;
          } catch (e) {
            acks.push({ ok: false, scope: 'action', id: String(action.id), error: (e as Error).message });
          }
        }

        // ── surface-scoped report ────────────────────────────────────
        const surfKey = `surface:${String(surface.id)}`;
        const surfEntry = index[surfKey];
        if (!surfEntry) continue;

        const surfFoundEntities: ReportEntityInput[] = [];
        const absent: string[] = [];

        // Same gate as actions: any status but `missing` resolves the children.
        // A `partial` surface still has its indexed states and invariants in the
        // code; gating on `implemented` reported every one of them missing while
        // the sync said ok with zero orphans.
        if (surfEntry.status !== 'missing') {
          for (const sd of surface.stateDefinitions) {
            const childKey = `state:${String(sd.path)}`;
            const loc = locate(childKey, absent);
            if (loc) {
              surfFoundEntities.push({ entityType: 'state', entityId: String(sd.id), locations: [loc] });
            }
          }
          for (const r of surface.rules) {
            const childKey = `surface_rule:${String(r.id)}`;
            const loc = locate(childKey, absent);
            if (loc) {
              surfFoundEntities.push({ entityType: 'surface_rule', entityId: String(r.id), locations: [loc] });
            }
          }
          for (const inv of surface.invariants) {
            const childKey = `surface_invariant:${String(inv.id)}`;
            const loc = locate(childKey, absent);
            if (loc) {
              surfFoundEntities.push({ entityType: 'surface_invariant', entityId: String(inv.id), locations: [loc] });
            }
          }
        }

        if (absent.length > 0) incomplete.push({ key: surfKey, featureId: String(featureId), missing: absent });

        const surfAuditMeta = extractAuditMeta(surfEntry);
        try {
          const result = await reportImplementationStatus({
            featureId,
            surfaceId: surface.id,
            foundEntities: surfFoundEntities,
            ...(surfAuditMeta !== undefined ? { auditMeta: surfAuditMeta } : {})
          });
          acks.push({
            ok: true,
            scope: 'surface',
            slug: result.slug,
            revision: result.revision,
            found: result.foundEntities.length,
            missing: result.missingEntities.length
          });
        } catch (e) {
          acks.push({ ok: false, scope: 'surface', id: String(surface.id), error: (e as Error).message });
        }
      }
      } // end for (const exp of features)

      const successes = acks.filter((a) => (a as { ok: boolean }).ok).length;
      const skipped =
        features.reduce(
          (n, exp) => n + exp.surfaces.reduce((m, s) => m + s.actions.length + 1, 0),
          0
        ) - acks.length;
      const healable = staleEntries.filter((s) => s.suggestedLine !== undefined);
      const unhealable = staleEntries.filter((s) => s.suggestedLine === undefined);

      // Surface any keys in `.unspa.json` that don't correspond to a spec
      // entity. Pre-0.1.5 these were silently ignored, masking wrong-format
      // keys (e.g. `action:add-to-cart` when the spec uses 8-char hex ids).
      const orphans = findOrphanKeys(index, expectedKeys, stateRenameTargets(features));
      // Keys several features declare: one entry cannot describe them all.
      const shared = findSharedKeys(index, features);
      // What verifies each acceptance criterion, read off the `criterion:<id>`
      // entries. Those entries never enter the action/surface loop above, so
      // they change neither `synced` nor `skipped`, and a malformed verification
      // block is reported here instead of failing the sync. This block is the
      // answer; what is KEPT of it was written per feature above.
      const criteria = buildCriteriaIndexReport(features, index);

      // `ok` is false when ANY of these hold: a per-entity report failed,
      // an index entry didn't match a spec entity, OR nothing landed at all
      // (synced=0 is overwhelmingly a misconfiguration, not a no-op success).
      //
      // An index carrying only acceptance criteria posts no action or surface
      // report, and that is NOT a misconfiguration: the criteria are what it came
      // to say, and they landed. Reporting failure there sent a caller looking for
      // a problem that did not exist, right after it had done the work correctly.
      const nothingLanded = acks.length === 0 && criteria.indexed === 0;
      const ok =
        successes === acks.length &&
        orphans.length === 0 &&
        !nothingLanded &&
        criteriaNotKept.length === 0;

      return text(
        trackTokens('sync_from_index', {
          ok,
          projectId: String(project.id),
          featureIds: features.map((f) => String(f.id)),
          synced: acks.length,
          successes,
          failures: acks.length - successes,
          skipped,
          healed: {
            total: healed.length,
            entries: healed
          },
          stale: {
            total: staleEntries.length,
            healable: healable.length,
            unhealable: unhealable.length,
            entries: staleEntries
          },
          orphans: {
            total: orphans.length,
            entries: orphans
          },
          shared: {
            total: shared.length,
            entries: shared
          },
          incomplete: {
            total: incomplete.length,
            entries: incomplete
          },
          criteria,
          ...(criteriaNotKept.length > 0 ? { criteriaNotKept } : {}),
          verified: { actions: verifiedActions, cleared: clearedActions },
          acks
        })
      );
    }
  );
};
