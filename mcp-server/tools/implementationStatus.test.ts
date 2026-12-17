import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  buildExpectedIndexKeys,
  buildKeyOwners,
  findOrphanKeys,
  entryToLocation,
  findSharedKeys,
  healIndexLines
} from './implementationStatus';
import type { Feature } from '../../src/features/behavior-model/domain/entities/Feature';
import type { BehavioralIndex } from '../repo-link';

const writeFixture = (root: string, relPath: string, content: string): void => {
  const abs = join(root, relPath);
  mkdirSync(join(abs, '..'), { recursive: true });
  writeFileSync(abs, content, 'utf8');
};

describe('healIndexLines', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'unspa-heal-'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('rewrites the line number when the signature has shifted past the freshness window', () => {
    // Prepend 5 blank lines so the signature lands at line 8 instead of 1.
    writeFixture(
      root,
      'store.ts',
      '\n\n\n\n\n\nclass GraphStore {\n  scope = $state(0);\n}\n'
    );
    const index: BehavioralIndex = {
      'action:foo': {
        status: 'implemented',
        file: 'store.ts',
        line: 1,
        signature: 'class GraphStore {'
      }
    };
    const { healed, nextIndex } = healIndexLines(index, root, new Map());
    expect(healed).toHaveLength(1);
    expect(healed[0]).toMatchObject({
      key: 'action:foo',
      file: 'store.ts',
      previousLine: 1,
      line: 7
    });
    expect(nextIndex['action:foo']?.line).toBe(7);
  });

  it('leaves entries alone when the signature is at the indexed line', () => {
    writeFixture(root, 'store.ts', 'class GraphStore {\n}\n');
    const index: BehavioralIndex = {
      'action:foo': {
        status: 'implemented',
        file: 'store.ts',
        line: 1,
        signature: 'class GraphStore {'
      }
    };
    const { healed, nextIndex } = healIndexLines(index, root, new Map());
    expect(healed).toHaveLength(0);
    expect(nextIndex['action:foo']?.line).toBe(1);
  });

  it('tolerates a small drift (±2 lines) without healing', () => {
    writeFixture(root, 'store.ts', '\n\nclass GraphStore {\n}\n');
    const index: BehavioralIndex = {
      'action:foo': {
        status: 'implemented',
        file: 'store.ts',
        line: 1,
        signature: 'class GraphStore {'
      }
    };
    const { healed } = healIndexLines(index, root, new Map());
    // Signature now at line 3, indexed at 1 → drift 2 → still within window.
    expect(healed).toHaveLength(0);
  });

  it('skips missing entries and entries without signatures', () => {
    writeFixture(root, 'store.ts', '\n\n\n\nfoo()\n');
    const index: BehavioralIndex = {
      'a': { status: 'missing', file: 'store.ts', line: 1, signature: 'foo()' },
      'b': { status: 'implemented', file: 'store.ts', line: 1, signature: '' }
    };
    const { healed } = healIndexLines(index, root, new Map());
    expect(healed).toHaveLength(0);
  });

  it('skips entries whose file cannot be read', () => {
    const index: BehavioralIndex = {
      'a': {
        status: 'implemented',
        file: 'does-not-exist.ts',
        line: 1,
        signature: 'class Foo {'
      }
    };
    const { healed } = healIndexLines(index, root, new Map());
    expect(healed).toHaveLength(0);
  });

  it('skips entries whose signature is no longer in the file (unhealable)', () => {
    writeFixture(root, 'store.ts', 'class Bar {\n}\n');
    const index: BehavioralIndex = {
      'a': {
        status: 'implemented',
        file: 'store.ts',
        line: 1,
        signature: 'class GoneForever {'
      }
    };
    const { healed, nextIndex } = healIndexLines(index, root, new Map());
    expect(healed).toHaveLength(0);
    expect(nextIndex['a']?.line).toBe(1);
  });

  // Two handlers ending the same way: the signature is on the indexed line AND
  // on an earlier one. The entry has not moved; healing used to rewrite it to
  // the first occurrence in the file, and persist that wrong line to disk.
  it('leaves an entry alone when its line still carries a signature the file repeats', () => {
    writeFixture(
      root,
      'routes.ts',
      [
        'export const create = async () => {',
        '  await save();',
        '  return json({ ok: true });',
        '};',
        '',
        'export const remove = async () => {',
        '  await drop();',
        '  return json({ ok: true });',
        '};'
      ].join('\n')
    );
    const index: BehavioralIndex = {
      'action:remove': { status: 'implemented', file: 'routes.ts', line: 8, signature: 'return json({ ok: true });' }
    };
    const { healed, nextIndex } = healIndexLines(index, root, new Map());
    expect(healed).toEqual([]);
    expect(nextIndex['action:remove']?.line).toBe(8);
  });

  it('heals a moved entry to the occurrence nearest its indexed line', () => {
    // The signature sits at line 1 and, after six lines were inserted above the
    // second handler, at line 16 (indexed at 10).
    const filler = Array.from({ length: 13 }, (_, i) => `const filler${i} = ${i};`);
    writeFixture(
      root,
      'routes.ts',
      ['  return json({ ok: true });', ...filler, '', '  return json({ ok: true });'].join('\n')
    );
    const index: BehavioralIndex = {
      'action:remove': { status: 'implemented', file: 'routes.ts', line: 10, signature: 'return json({ ok: true });' }
    };
    const { healed } = healIndexLines(index, root, new Map());
    expect(healed).toEqual([{ key: 'action:remove', file: 'routes.ts', previousLine: 10, line: 16 }]);
  });

  it('reads the line through CRLF endings, tabs and non-ASCII text', () => {
    const dash = '\u2014';
    writeFixture(
      root,
      'copy.ts',
      ['const a = 1;', '', '', '', '', '', `\tconst label = 'Saved ${dash} all good';`, ''].join('\r\n')
    );
    const index: BehavioralIndex = {
      'action:copy': { status: 'implemented', file: 'copy.ts', line: 1, signature: `const   label = 'Saved ${dash} all good';` }
    };
    const { healed } = healIndexLines(index, root, new Map());
    expect(healed).toEqual([{ key: 'action:copy', file: 'copy.ts', previousLine: 1, line: 7 }]);
  });
});

describe('entryToLocation', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'unspa-locate-'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('reads an entry fresh when its line still carries the signature the file repeats', () => {
    writeFixture(root, 'routes.ts', ['  return json({ ok: true });', '', '', '', '', '  return json({ ok: true });'].join('\n'));
    const loc = entryToLocation(
      { status: 'implemented', file: 'routes.ts', line: 6, signature: 'return json({ ok: true });' },
      root,
      new Map()
    );
    expect(loc.stale).toBeUndefined();
    expect(loc.line).toBe(6);
  });

  it('keeps the repository an entry names on its place of code (EVO-267) [criterion:ac-leaf-7b2c829d-a41e-4174-b536-490160d9dd16]', () => {
    const entry = { status: 'implemented' as const, repository: 'acme/engine', file: 'src/freeze.ts', line: 3, signature: 'export function freeze(pond) {' };
    expect(entryToLocation(entry)).toEqual({ repository: 'acme/engine', file: 'src/freeze.ts', line: 3, snippet: 'export function freeze(pond) {' });
    expect(entryToLocation({ ...entry, repository: undefined })).not.toHaveProperty('repository');
  });

  // A short signature (a closing call, a one-word statement) was never searched
  // for, so its entry read stale on every sync even at its exact line.
  it('reads a short signature fresh at its own line', () => {
    writeFixture(root, 'tick.ts', ['let n = 0;', 'tick();', 'done();'].join('\n'));
    const loc = entryToLocation({ status: 'implemented', file: 'tick.ts', line: 2, signature: 'tick()' }, root, new Map());
    expect(loc.stale).toBeUndefined();
    expect(loc.line).toBe(2);
  });

  it('still reads stale a signature the file no longer holds', () => {
    writeFixture(root, 'tick.ts', ['let n = 0;', 'other();'].join('\n'));
    const loc = entryToLocation({ status: 'implemented', file: 'tick.ts', line: 2, signature: 'tick()' }, root, new Map());
    expect(loc.stale).toBe(true);
  });
});

const indexEntry = (file = 'foo.ts'): BehavioralIndex[string] => ({
  status: 'implemented',
  file,
  line: 1,
  signature: 'x'
});

describe('findOrphanKeys', () => {
  it('returns empty when every index key is in the spec', () => {
    const index: BehavioralIndex = {
      'action:a1b2c3d4': indexEntry(),
      'surface:deadbeef': indexEntry()
    };
    const expected = new Set(['action:a1b2c3d4', 'surface:deadbeef']);
    expect(findOrphanKeys(index, expected)).toEqual([]);
  });

  it('flags a slug-shaped action key with a targeted hint about hex ids', () => {
    const index: BehavioralIndex = {
      'action:add-to-cart': indexEntry()
    };
    const expected = new Set(['action:a1b2c3d4']);
    const orphans = findOrphanKeys(index, expected);
    expect(orphans).toHaveLength(1);
    expect(orphans[0]?.key).toBe('action:add-to-cart');
    expect(orphans[0]?.hint).toMatch(/8-char hex/);
    expect(orphans[0]?.hint).toMatch(/get_behavioral_index|get_feature/);
  });

  // A criterion carried by a feature is keyed `ac-leaf-<id>`, and that id is not a
  // hex. The old hint asserted it was, which sent a caller hunting for an id that
  // does not exist right after it had nearly got the key right.
  it('tells a criterion key both forms it accepts, whatever shape it was given', () => {
    // The three shapes a caller actually tries: the bare uuid the features section
    // reports, its first 8 characters, and a hand-written slug. None of them is the
    // key, and all three used to be answered with something that was not the fix.
    for (const key of [
      'criterion:b69aca3f-bf96-4e8e-875d-7b38e6ae16c9',
      'criterion:b69aca3f',
      'criterion:ac-cadence-1'
    ]) {
      const orphans = findOrphanKeys({ [key]: indexEntry() }, new Set());
      expect(orphans).toHaveLength(1);
      expect(orphans[0]?.hint).toMatch(/ac-leaf-/);
      expect(orphans[0]?.hint).toMatch(/get_section\(features\)/);
    }
  });

  // Tonight's orphan: `criterion:ff115da8` was well formed; its criterion had
  // been removed from the spec. The hint still told the caller to prefix the id,
  // sending them after a key that does not exist instead of saying the entry
  // maps a criterion the project no longer has.
  it('says a well-formed criterion key matches no criterion of the project, rather than its form is wrong', () => {
    const expected = new Set(['criterion:a1b2c3d4', 'criterion:ac-leaf-b69aca3f-bf96-4e8e-875d-7b38e6ae16c9']);
    const [orphan] = findOrphanKeys({ 'criterion:ff115da8': indexEntry() }, expected);
    expect(orphan?.hint).toMatch(/no acceptance criterion of this project has the id `ff115da8`/i);
    expect(orphan?.hint).toMatch(/removed/);
  });

  it('names the exact key when the id is the bare or short form of a criterion carried by a feature', () => {
    const expected = new Set(['criterion:ac-leaf-b69aca3f-bf96-4e8e-875d-7b38e6ae16c9']);
    for (const key of ['criterion:b69aca3f-bf96-4e8e-875d-7b38e6ae16c9', 'criterion:b69aca3f', 'criterion:ac-leaf-b69aca3f']) {
      const [orphan] = findOrphanKeys({ [key]: indexEntry() }, expected);
      expect(orphan?.hint).toContain('`criterion:ac-leaf-b69aca3f-bf96-4e8e-875d-7b38e6ae16c9`');
    }
  });

  it('keeps naming hex alone for the types that only take one', () => {
    const orphans = findOrphanKeys({ 'action:add-to-cart': indexEntry() }, new Set());
    expect(orphans[0]?.hint).toMatch(/8-char hex/);
    expect(orphans[0]?.hint).not.toMatch(/ac-leaf-/);
  });

  it('flags slug-shaped keys for every id-keyed type', () => {
    const index: BehavioralIndex = {
      'surface:checkout': indexEntry(),
      'rule:must-be-logged-in': indexEntry(),
      'invariant:cart-not-empty': indexEntry(),
      'transition:idle-to-loading': indexEntry(),
      'surface_rule:gate': indexEntry(),
      'surface_invariant:visible': indexEntry(),
      'entity:user-account': indexEntry()
    };
    const orphans = findOrphanKeys(index, new Set());
    expect(orphans).toHaveLength(7);
    for (const o of orphans) {
      expect(o.hint).toMatch(/8-char hex/);
    }
  });

  it('does NOT demand hex for event names or state paths', () => {
    const index: BehavioralIndex = {
      'event:UserSignedIn': indexEntry(),
      'state:cart.itemCount': indexEntry()
    };
    const orphans = findOrphanKeys(index, new Set());
    expect(orphans).toHaveLength(2);
    for (const o of orphans) {
      // Should fall through to the generic "not found in spec" hint —
      // event names and state paths legitimately are not hex.
      expect(o.hint).not.toMatch(/8-char hex/);
      expect(o.hint).toMatch(/not found in any feature spec/i);
    }
  });

  it('names the key a renamed state path moved to', () => {
    const orphans = findOrphanKeys(
      { 'state:tide.level': indexEntry() },
      new Set(['state:tide.height']),
      new Map([['state:tide.level', ['state:tide.height']]])
    );
    expect(orphans).toEqual([
      {
        key: 'state:tide.level',
        hint: 'State renamed to `state:tide.height`: move this entry to that key, keeping its file and line.',
        renamedTo: ['state:tide.height']
      }
    ]);
  });

  it('without a recorded rename, suggests the current state paths that look like it', () => {
    const orphans = findOrphanKeys(
      { 'state:tide.level': indexEntry() },
      new Set(['state:sea.level', 'state:tide.height', 'state:wind.speed', 'action:a1b2c3d4'])
    );
    expect(orphans).toHaveLength(1);
    expect(orphans[0]?.renamedTo).toBeUndefined();
    expect(orphans[0]?.hint).toMatch(/not found in any feature spec/i);
    // Same last segment first, then same parent; unrelated paths are left out.
    expect(orphans[0]?.hint).toMatch(/closest current paths are `state:sea\.level`, `state:tide\.height`\.$/);
  });

  it('accepts 36-char legacy UUIDs as valid id-portion shape', () => {
    const index: BehavioralIndex = {
      'action:11111111-2222-3333-4444-555555555555': indexEntry()
    };
    const orphans = findOrphanKeys(index, new Set());
    expect(orphans).toHaveLength(1);
    // Generic "not found in spec" — the id shape is fine, but the spec
    // doesn't have a matching entity (likely removed or wrong feature).
    expect(orphans[0]?.hint).toMatch(/not found in any feature spec/i);
    expect(orphans[0]?.hint).not.toMatch(/8-char hex/);
  });

  it('flags a key with no colon separator at all', () => {
    const index: BehavioralIndex = { 'just-a-slug': indexEntry() };
    const orphans = findOrphanKeys(index, new Set());
    expect(orphans).toHaveLength(1);
    expect(orphans[0]?.hint).toMatch(/no `:` separator/);
  });

  it('does not flag expected keys even when their id portion looks slug-like', () => {
    // event names are expected to be non-hex; the spec uses them verbatim
    // as the id portion of `event:` keys.
    const index: BehavioralIndex = {
      'event:UserSignedIn': indexEntry()
    };
    const expected = new Set(['event:UserSignedIn']);
    expect(findOrphanKeys(index, expected)).toEqual([]);
  });
});

describe('buildExpectedIndexKeys', () => {
  it('accepts every documented key form, not just what coverage reports consume', () => {
    const feature = {
      id: 'f1',
      name: 'Cart',
      surfaces: [
        {
          id: 'surf1',
          name: 'Checkout',
          type: 'screen',
          stateDefinitions: [{ id: 'sd1', path: 'cart.itemCount', type: 'number', defaultValue: 0 }],
          rules: [{ id: 'sr1' }],
          invariants: [{ id: 'si1' }],
          transitions: [{ id: 'st1', target: 'surf1' }],
          actions: [
            {
              id: 'act1',
              name: 'Add To Cart',
              rules: [{ id: 'ar1' }],
              invariants: [{ id: 'ai1' }],
              transitions: [{ id: 'at1', target: 'surf1' }],
              emittedEvents: ['cart.updated']
            }
          ]
        }
      ],
      entities: [{ id: 'en1', namespace: 'cart', fields: [] }],
      events: [
        { id: 'ev1', name: 'cart.updated' },
        { id: 'ev2', name: 'never.emitted' }
      ],
      featureInvariants: [{ id: 'fi1' }]
    } as never;

    const keys = buildExpectedIndexKeys([feature]);

    // The forms the coverage reports consume.
    for (const key of [
      'surface:surf1',
      'action:act1',
      'state:cart.itemCount',
      'surface_rule:sr1',
      'surface_invariant:si1',
      'rule:ar1',
      'invariant:ai1',
      'transition:at1',
      'event:cart.updated'
    ]) {
      expect(keys.has(key), key).toBe(true);
    }

    // The documented forms that were previously flagged as orphans.
    for (const key of ['entity:en1', 'invariant:fi1', 'transition:st1', 'event:never.emitted']) {
      expect(keys.has(key), key).toBe(true);
    }

    expect(keys.has('action:ghost')).toBe(false);
  });
});

describe('findSharedKeys', () => {
  /** Two features that both declare `session.role`, plus one id each. */
  const feature = (id: string, actionId: string): Feature =>
    ({
      id,
      name: id,
      surfaces: [
        {
          id: `srf-${id}`,
          name: 'S',
          type: 'screen',
          stateDefinitions: [{ id: `sd-${id}`, path: 'session.role', type: 'string' }],
          actions: [
            {
              id: actionId,
              name: 'A',
              intent: 'i',
              parameters: [],
              requiredStates: [],
              rules: [],
              invariants: [],
              effects: [],
              emittedEvents: [],
              transitions: []
            }
          ],
          rules: [],
          invariants: [],
          transitions: []
        }
      ],
      personas: [],
      resources: [],
      entities: [],
      createdAt: 'x',
      updatedAt: 'x'
    }) as unknown as Feature;

  const features = [feature('feat-a', 'a1b2c3d4'), feature('feat-b', 'deadbeef')];

  it('names the key and every feature that declares it', () => {
    const shared = findSharedKeys(
      { 'state:session.role': indexEntry(), 'action:a1b2c3d4': indexEntry() },
      features
    );

    expect(shared).toHaveLength(1);
    expect(shared[0]?.key).toBe('state:session.role');
    expect(shared[0]?.featureIds).toEqual(['feat-a', 'feat-b']);
    expect(shared[0]?.hint).toMatch(/ONE entry/);
  });

  it('stays quiet about a shared key the index does not carry', () => {
    expect(findSharedKeys({ 'action:a1b2c3d4': indexEntry() }, features)).toEqual([]);
  });

  it('stays quiet when nothing is shared', () => {
    expect(findSharedKeys({ 'action:a1b2c3d4': indexEntry() }, [features[0]!])).toEqual([]);
  });

  it('keeps buildExpectedIndexKeys answering the same set it always did', () => {
    const owners = buildKeyOwners(features);
    expect(buildExpectedIndexKeys(features)).toEqual(new Set(owners.keys()));
    expect(owners.get('state:session.role')).toEqual(['feat-a', 'feat-b']);
  });
});

describe('criterion index keys', () => {
  const feature = {
    id: 'f1',
    name: 'Footsteps',
    surfaces: [],
    acceptanceCriteria: [{ id: 'c0ffee12', title: 'Shallow water is audible' }]
  } as unknown as Feature;

  it('expects a criterion:<id> key for every acceptance criterion', () => {
    expect(buildExpectedIndexKeys([feature]).has('criterion:c0ffee12')).toBe(true);
  });

  it('does not report such an entry as an orphan', () => {
    const index: BehavioralIndex = { 'criterion:c0ffee12': indexEntry('footsteps.test.ts') };
    expect(findOrphanKeys(index, buildExpectedIndexKeys([feature]))).toEqual([]);
  });

  it('gives a slug-shaped criterion key the hex id hint, like the other id keyed types', () => {
    const index: BehavioralIndex = { 'criterion:shallow-water': indexEntry() };
    const orphans = findOrphanKeys(index, buildExpectedIndexKeys([feature]));
    expect(orphans).toHaveLength(1);
    expect(orphans[0]!.hint).toContain('8-char hex');
  });
});
