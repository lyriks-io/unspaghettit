import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { fixedClock } from '../src/shared/domain/Clock';
import { InMemoryFeatureRepository } from '../src/features/behavior-model/infrastructure/persistence/InMemoryFeatureRepository';
import { storefrontFeature } from '../src/features/behavior-model/infrastructure/seed/seedStorefront';
import { InMemoryProjectRepository } from '../src/features/projects/infrastructure/persistence/InMemoryProjectRepository';
import type { Project } from '../src/features/projects/domain/entities/Project';
import type { ProjectId } from '../src/features/projects/domain/value-objects/ids';
import { buildServer } from './server';
import type { ProverLoad } from '../src/features/prover/loadProver';

let nextId = 0;
const fixedIds = () => `test-id-${nextId++}`;

const setup = async () => {
  nextId = 0;
  const repo = new InMemoryFeatureRepository();
  await repo.save(storefrontFeature);
  const server = buildServer(repo, {
    ids: fixedIds,
    clock: fixedClock('2026-05-09T00:00:00.000Z')
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { client, server, repo };
};

const parseTextContent = (result: unknown): unknown => {
  const r = result as { content: readonly { type: string; text: string }[] };
  const first = r.content[0];
  if (!first || first.type !== 'text') throw new Error('expected text content');
  return JSON.parse(first.text);
};

/** The id of the one entity a freshly-seeded test feature carries. */
const addOrderId = async (
  repo: InMemoryFeatureRepository,
  featureId: string
): Promise<string> => {
  const feature = await repo.get(featureId as never);
  const entity = feature?.entities[0];
  if (!entity) throw new Error(`feature ${featureId} has no entity`);
  return String(entity.id);
};

describe('MCP server', () => {
  it('creates canonical state and projects it into another feature by stable id', async () => {
    const { client, server } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_project',
        arguments: {
          name: 'Returns',
          description: 'Return lifecycle',
          features: [
            { name: 'Behavior', description: 'Canonical behavior' },
            { name: 'Leaf', description: 'Leaf capability' }
          ]
        }
      })
    ) as { id: string; features: readonly { id: string }[] };
    const behaviorId = created.features[0]!.id;
    const leafId = created.features[1]!.id;
    const behaviorSurface = parseTextContent(
      await client.callTool({
        name: 'add_surface',
        arguments: {
          featureId: behaviorId,
          name: 'Journey',
          type: 'screen',
          description: 'Journey surface'
        }
      })
    ) as { id: string };
    const leafSurface = parseTextContent(
      await client.callTool({
        name: 'add_surface',
        arguments: { featureId: leafId, name: 'Leaf', type: 'screen', description: 'Leaf surface' }
      })
    ) as { id: string };
    const canonical = parseTextContent(
      await client.callTool({
        name: 'add_state_variable',
        arguments: {
          projectId: created.id,
          path: 'rma.status',
          type: 'string',
          defaultValue: 'requested',
          description: 'Canonical return lifecycle',
          owner: { featureId: behaviorId, surfaceId: behaviorSurface.id }
        }
      })
    ) as { id: string };

    const projected = parseTextContent(
      await client.callTool({
        name: 'add_state_definition',
        arguments: {
          featureId: leafId,
          surfaceId: leafSurface.id,
          stateVariableId: canonical.id
        }
      })
    ) as { ok: boolean };
    const listed = parseTextContent(
      await client.callTool({
        name: 'list_state_variables',
        arguments: { projectId: created.id }
      })
    ) as { stateVariables: readonly { id: string; readers: readonly { surfaceId: string }[] }[] };

    expect(projected.ok).toBe(true);
    expect(listed.stateVariables).toHaveLength(1);
    expect(listed.stateVariables[0]).toMatchObject({ id: canonical.id });
    expect(listed.stateVariables[0]!.readers).toContainEqual(
      expect.objectContaining({ surfaceId: leafSurface.id })
    );
    await client.close();
    await server.close();
  });

  // The one place the tool names are pinned: they are the contract AI clients
  // call, so a rename or a removal must be a deliberate edit of this list.
  it('exposes exactly the tool names AI clients call (the MCP contract)', async () => {
    const { client, server } = await setup();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'add_acceptance_criterion',
      'add_action',
      'add_action_invariant',
      'add_action_rule',
      'add_constant',
      'add_effect',
      'add_entity',
      'add_entity_field',
      'add_event',
      'add_feature_invariant',
      'add_feature_tag',
      'add_feature_to_project',
      'add_parameter',
      'add_persona',
      'add_project_invariant',
      'add_project_tag',
      'add_reachability_goal',
      'add_resource',
      'add_scenario',
      'add_state_definition',
      'add_state_variable',
      'add_surface',
      'add_surface_invariant',
      'add_surface_rule',
      'add_transition',
      'add_value_set',
      'apply_batch',
      'apply_project_batch',
      'attach_source_file',
      'attach_source_path',
      'classify_source',
      'compare_behavior',
      'create_feature',
      'create_project',
      'declare_core_feature',
      'delete_feature',
      'delete_project',
      'dequeue',
      'describe_operations',
      'dispose_candidate',
      'dry_run_simulate',
      'enqueue',
      'finalize_analysis',
      'find_state_references',
      'flag_conflict',
      'generate_types',
      'get_action',
      'get_behavioral_index',
      'get_digest',
      'get_drift',
      'get_feature',
      'get_implementation_gaps',
      'get_implementation_status',
      'get_neighborhood',
      'get_next_queued',
      'get_project',
      'get_project_aggregate',
      'get_provenance',
      'get_repo_context',
      'get_source',
      'get_source_coverage',
      'get_spec_gaps',
      'get_surface',
      'link_project_definition',
      'link_state_variable',
      'list_actions',
      'list_feature_ids',
      'list_features',
      'list_project_library',
      'list_projects',
      'list_queue',
      'list_sources',
      'list_state_variables',
      'model_check',
      'move_action',
      'move_feature_in_project',
      'move_parameter',
      'move_state_definition',
      'move_surface',
      'outline_repo',
      'promote_to_project_library',
      'propose_evolution',
      'record_element_span',
      'record_element_spans',
      'remove_acceptance_criterion',
      'remove_action',
      'remove_action_invariant',
      'remove_action_rule',
      'remove_constant',
      'remove_core_feature',
      'remove_effect',
      'remove_entity',
      'remove_entity_field',
      'remove_event',
      'remove_feature_from_project',
      'remove_feature_invariant',
      'remove_feature_tag',
      'remove_parameter',
      'remove_persona',
      'remove_project_definition',
      'remove_project_invariant',
      'remove_project_tag',
      'remove_reachability_goal',
      'remove_resource',
      'remove_scenario',
      'remove_source',
      'remove_state_definition',
      'remove_state_variable',
      'remove_surface',
      'remove_surface_invariant',
      'remove_surface_rule',
      'remove_transition',
      'remove_value_set',
      'reorder_queue',
      'replace_project',
      'report_implementation_status',
      'report_implementation_status_batch',
      'reset_analysis',
      'resolve_conflict',
      'run_all_scenarios',
      'save_feature',
      'score_feature',
      'seed_index_from_analysis',
      'set_expected_actions',
      'set_feature_core',
      'set_non_goals',
      'set_queue_target',
      'simulate_steps',
      'stage_candidate',
      'stage_candidates',
      'sync_from_index',
      'unlink_project_definition',
      'update_acceptance_criterion',
      'update_action',
      'update_action_invariant',
      'update_action_rule',
      'update_constant',
      'update_core_feature',
      'update_effect',
      'update_entity',
      'update_entity_field',
      'update_event',
      'update_feature',
      'update_feature_invariant',
      'update_parameter',
      'update_persona',
      'update_project',
      'update_project_invariant',
      'update_reachability_goal',
      'update_resource',
      'update_scenario',
      'update_state_definition',
      'update_state_variable',
      'update_surface',
      'update_surface_invariant',
      'update_surface_rule',
      'update_transition',
      'update_value_set',
      'verify',
    ]);
    await server.close();
  });

  // Criteria 922ee1bd, f0c19aec: proof is a module of its own, and a module that does not match never proves.
  describe('without a loaded proof module', () => {
    const connect = async (prover: ProverLoad) => {
      const repo = new InMemoryFeatureRepository();
      await repo.save(storefrontFeature);
      const server = buildServer(repo, { ids: fixedIds, clock: fixedClock('2026-05-09T00:00:00.000Z'), prover });
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: 'test-client', version: '0.0.0' });
      await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
      return { client, server };
    };
    const proofTools = ['prove_feature_rules', 'prove_project_invariants', 'solver_status', 'what_if', 'what_if_project'];

    it('offers no proof, what-if or solver tool where none was asked for', async () => {
      const { client, server } = await connect({ state: 'not-asked' });
      const names = (await client.listTools()).tools.map((t) => t.name);
      expect(names.filter((name) => proofTools.includes(name))).toEqual([]);
      await server.close();
    });

    it('says why the solver did not start where the module asked for did not load, and offers nothing else', async () => {
      const reason = 'the proof module @lyriks/unspa-prover 0.27.0 was built for engine contract 2, and this engine (unspaghettit 0.26.0) offers contract 1';
      const { client, server } = await connect({ state: 'failed', module: '@lyriks/unspa-prover', reason });
      const names = (await client.listTools()).tools.map((t) => t.name);
      expect(names.filter((name) => proofTools.includes(name))).toEqual(['solver_status']);
      expect(parseTextContent(await client.callTool({ name: 'solver_status', arguments: {} }))).toEqual({
        kind: 'none',
        reason,
        prover: { name: '@lyriks/unspa-prover' }
      });
      const gaps = parseTextContent(
        await client.callTool({ name: 'get_spec_gaps', arguments: { featureId: String(storefrontFeature.id) } })
      ) as { gaps: { code: string; reason: string }[]; proof: { solver: string } };
      expect(gaps.gaps.filter((g) => g.code === 'solver-unavailable')).toHaveLength(1);
      expect(gaps.proof.solver).toBe('unavailable');
      await server.close();
    });
  });

  it('get_repo_context returns linkedProjectId + features[] when a repo link is bound', async () => {
    // Wire a project that owns the seeded storefront feature, then build the
    // server with a repoContext binding (mimics what mcp-server/bin.ts does
    // when started inside a repo that has run `unspa link`).
    const repo = new InMemoryFeatureRepository();
    await repo.save(storefrontFeature);
    const projectRepo = new InMemoryProjectRepository();
    const project: Project = {
      id: 'proj-storefront' as ProjectId,
      name: 'Storefront',
      description: 'A demo project that owns the storefront feature.',
      featureIds: [storefrontFeature.id],
      createdAt: '2026-05-09T00:00:00.000Z',
      updatedAt: '2026-05-09T00:00:00.000Z'
    };
    await projectRepo.save(project);
    const server = buildServer(repo, {
      ids: fixedIds,
      clock: fixedClock('2026-05-09T00:00:00.000Z'),
      projectRepo,
      repoContext: {
        cwd: '/tmp/fake',
        linkPath: '/tmp/fake/.unspa.json',
        link: { projectId: 'proj-storefront', projectName: 'Storefront' }
      }
    });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test-client', version: '0.0.0' });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    const result = await client.callTool({ name: 'get_repo_context', arguments: {} });
    const payload = parseTextContent(result) as {
      linked: boolean;
      linkedProjectId: string | null;
      linkedProjectName: string | null;
      features: readonly { id: string; name: string }[];
      version?: string;
    };

    expect(payload.linked).toBe(true);
    expect(payload.linkedProjectId).toBe('proj-storefront');
    expect(payload.linkedProjectName).toBe('Storefront');
    expect(payload.features).toEqual([{ id: storefrontFeature.id, name: storefrontFeature.name }]);
    // The running server version rides along so the agent can surface an
    // available update; the update-availability fields appear only when the
    // (cache-only) check has recorded a newer release.
    expect(typeof payload.version).toBe('string');
    await server.close();
  });

  it('lists the operations reference resource (not only resolvable by URI)', async () => {
    const { client, server } = await setup();
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri)).toContain('unspa://operations');
    await server.close();
  });

  it('describe_operations returns a non-empty schema for a known op kind', async () => {
    const { client, server } = await setup();
    const result = await client.callTool({
      name: 'describe_operations',
      arguments: { kind: 'add_surface' }
    });
    const payload = parseTextContent(result) as { ok: boolean; kind: string; schema: string };
    expect(payload.ok).toBe(true);
    expect(payload.kind).toBe('add_surface');
    expect(payload.schema.length).toBeGreaterThan(0);
    expect(payload.schema).toContain('add_surface');

    // No kind → the list of known kinds, so an author can discover them.
    const listed = parseTextContent(
      await client.callTool({ name: 'describe_operations', arguments: {} })
    ) as { kinds: readonly string[] };
    expect(listed.kinds).toContain('add_surface');
    expect(listed.kinds).toContain('add_action');
    await server.close();
  });

  it('exposes server instructions teaching the domain to a cold LLM', async () => {
    const { client, server } = await setup();
    const instructions = client.getInstructions();
    expect(instructions).toBeDefined();
    // Hits on the things a cold LLM needs to know to avoid mis-using the surface.
    expect(instructions).toMatch(/Feature/);
    expect(instructions).toMatch(/apply_batch/);
    expect(instructions).toMatch(/get_action/);
    expect(instructions).toMatch(/dotted/i);
    expect(instructions).toMatch(/never invent/i);
    await server.close();
  });

  it('list_features returns repository summaries', async () => {
    const { client, server } = await setup();
    const result = await client.callTool({ name: 'list_features', arguments: {} });
    const summaries = parseTextContent(result) as readonly { id: string; name: string }[];
    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.name).toBe('E-commerce storefront');
    await server.close();
  });

  it('get_action returns a focused payload that is far smaller than the full feature', async () => {
    const { client, server } = await setup();
    const focusedResult = await client.callTool({
      name: 'get_action',
      arguments: {
        featureId: storefrontFeature.id,
        actionId: 'seed-shop-cap-add-to-cart'
      }
    });
    const fullResult = await client.callTool({
      name: 'get_feature',
      arguments: { featureId: storefrontFeature.id, verbose: true }
    });
    const focusedText = (focusedResult as { content: { text: string }[] }).content[0]?.text ?? '';
    const fullText = (fullResult as { content: { text: string }[] }).content[0]?.text ?? '';
    expect(focusedText.length).toBeGreaterThan(0);
    expect(focusedText.length).toBeLessThan(fullText.length / 4);
    await server.close();
  });

  it('get_feature returns an index (no rule bodies) by default', async () => {
    const { client, server } = await setup();
    const indexResult = await client.callTool({
      name: 'get_feature',
      arguments: { featureId: storefrontFeature.id }
    });
    const verboseResult = await client.callTool({
      name: 'get_feature',
      arguments: { featureId: storefrontFeature.id, verbose: true }
    });
    const indexText = (indexResult as { content: { text: string }[] }).content[0]?.text ?? '';
    const verboseText = (verboseResult as { content: { text: string }[] }).content[0]?.text ?? '';
    expect(indexText.length).toBeGreaterThan(0);
    // Index drops every body field. Must be substantially smaller.
    expect(indexText.length).toBeLessThan(verboseText.length / 3);
    // And it must not leak rule bodies (the seed has rules; the index should not).
    expect(indexText).not.toMatch(/"rules":\s*\[/);
    await server.close();
  });

  it('get_action includes devContext when devContext is set on the feature', async () => {
    const { client, server } = await setup();
    await client.callTool({
      name: 'update_feature',
      arguments: {
        featureId: storefrontFeature.id,
        description: storefrontFeature.description,
        devContext: { mode: 'auto' }
      }
    });
    const result = await client.callTool({
      name: 'get_action',
      arguments: {
        featureId: storefrontFeature.id,
        actionId: 'seed-shop-cap-add-to-cart'
      }
    });
    const focused = parseTextContent(result) as {
      devContext?: { mode: string; conventions?: readonly string[] };
    };
    expect(focused.devContext?.mode).toBe('auto');
    expect(focused.devContext?.conventions?.length ?? 0).toBeGreaterThan(0);
    await server.close();
  });

  it('returns an MCP-shaped error when an action id does not exist', async () => {
    const { client, server } = await setup();
    const result = await client.callTool({
      name: 'get_action',
      arguments: { featureId: storefrontFeature.id, actionId: 'nope' }
    });
    const r = result as { isError: boolean; content: { text: string }[] };
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toMatch(/not found/i);
    await server.close();
  });

  it('create_feature persists a new empty feature and returns a slim ack', async () => {
    const { client, server, repo } = await setup();
    const result = await client.callTool({
      name: 'create_feature',
      arguments: { name: 'My new model', description: '  trim me  ' }
    });
    const ack = parseTextContent(result) as {
      ok: true;
      id: string;
      createdAt: string;
      updatedAt: string;
    };
    expect(ack.ok).toBe(true);
    expect(ack.id).toBe('test-id-0');
    expect(typeof ack.createdAt).toBe('string');
    expect(typeof ack.updatedAt).toBe('string');
    const persisted = await repo.get('test-id-0' as never);
    expect(persisted?.name).toBe('My new model');
    expect(persisted?.description).toBe('trim me');
    expect(persisted?.surfaces).toEqual([]);
    await server.close();
  });

  it('propose_evolution creates a dashed-placeholder action, then update_action accepts it', async () => {
    const { client, server, repo } = await setup();
    const surfaceId = String(storefrontFeature.surfaces[0]!.id);
    const proposed = await client.callTool({
      name: 'propose_evolution',
      arguments: {
        featureId: storefrontFeature.id,
        surfaceId,
        name: 'Sign in with SSO',
        intent: 'Federated login',
        rationale: 'Most competitors offer SSO',
        category: 'competitor'
      }
    });
    const ack = parseTextContent(proposed) as { ok: true; id: string };
    expect(ack.ok).toBe(true);

    const findAction = async () => {
      const feat = await repo.get(storefrontFeature.id);
      return feat?.surfaces.flatMap((s) => s.actions).find((a) => String(a.id) === ack.id);
    };

    const created = await findAction();
    expect(created?.evolution).toEqual({
      rationale: 'Most competitors offer SSO',
      category: 'competitor'
    });
    expect(created?.effects).toEqual([]); // skeleton body

    // Accept: clearing the marker promotes it to a committed action.
    await client.callTool({
      name: 'update_action',
      arguments: {
        featureId: storefrontFeature.id,
        surfaceId,
        actionId: ack.id,
        evolution: null
      }
    });
    const accepted = await findAction();
    expect(accepted?.evolution).toBeUndefined();
    await server.close();
  });

  it('update_feature patches only the provided fields and returns a slim ack', async () => {
    const { client, server, repo } = await setup();
    const result = await client.callTool({
      name: 'update_feature',
      arguments: { featureId: storefrontFeature.id, name: 'Renamed' }
    });
    const ack = parseTextContent(result) as {
      ok: true;
      featureId: string;
      updatedAt: string;
    };
    expect(ack.ok).toBe(true);
    expect(ack.featureId).toBe(storefrontFeature.id);
    expect(typeof ack.updatedAt).toBe('string');
    const persisted = await repo.get(storefrontFeature.id);
    expect(persisted?.name).toBe('Renamed');
    expect(persisted?.description).toBe(storefrontFeature.description);
    await server.close();
  });

  it('add_project_tag + remove_project_tag round-trip a tag on a freshly created project', async () => {
    const { client, server } = await setup();

    const created = await client.callTool({
      name: 'create_project',
      arguments: { name: 'eShop', description: 'Storefront experiments.' }
    });
    const { id: projectId } = parseTextContent(created) as { id: string };

    const added = await client.callTool({
      name: 'add_project_tag',
      arguments: { projectId, type: 'Team', value: 'Growth' }
    });
    const addedAck = parseTextContent(added) as {
      ok: true;
      tags: readonly { type: string; value: string }[];
    };
    // Authored casing survives byte-for-byte (external consumers match tag
    // values exactly), so "Team: Growth" is stored as typed, not lowercased.
    expect(addedAck.tags).toEqual([{ type: 'Team', value: 'Growth' }]);

    // Identity is still case-insensitive (tagKey), so a differently-cased
    // re-add dedupes into the existing entry and does NOT rewrite its casing.
    await client.callTool({
      name: 'add_project_tag',
      arguments: { projectId, type: 'team', value: 'GROWTH' }
    });
    const fetched = await client.callTool({
      name: 'get_project',
      arguments: { projectId }
    });
    const project = parseTextContent(fetched) as { tags?: readonly unknown[] };
    expect(project.tags).toEqual([{ type: 'Team', value: 'Growth' }]);

    const removed = await client.callTool({
      name: 'remove_project_tag',
      arguments: { projectId, type: 'Team', value: 'Growth' }
    });
    const removedAck = parseTextContent(removed) as { ok: true; tags: readonly unknown[] };
    expect(removedAck.tags).toEqual([]);

    await server.close();
  });

  it('add_feature_tag + remove_feature_tag round-trip a tag through the repository', async () => {
    const { client, server, repo } = await setup();

    const added = await client.callTool({
      name: 'add_feature_tag',
      arguments: { featureId: storefrontFeature.id, type: 'Domain', value: 'Commerce' }
    });
    const addedAck = parseTextContent(added) as {
      ok: true;
      tags: readonly { type: string; value: string }[];
    };
    expect(addedAck.ok).toBe(true);
    expect(addedAck.tags).toEqual([{ type: 'Domain', value: 'Commerce' }]);

    // Idempotent: re-adding the same tag is a no-op (deduped by tagKey).
    // Identity ignores case, but the stored spelling stays as first authored —
    // a lowercase re-add must not silently rewrite "Commerce" to "commerce".
    await client.callTool({
      name: 'add_feature_tag',
      arguments: { featureId: storefrontFeature.id, type: 'domain', value: 'commerce' }
    });
    const afterDuplicate = await repo.get(storefrontFeature.id);
    expect(afterDuplicate?.tags).toEqual([{ type: 'Domain', value: 'Commerce' }]);

    const removed = await client.callTool({
      name: 'remove_feature_tag',
      arguments: { featureId: storefrontFeature.id, type: 'Domain', value: 'Commerce' }
    });
    const removedAck = parseTextContent(removed) as { ok: true; tags: readonly unknown[] };
    expect(removedAck.tags).toEqual([]);
    const cleared = await repo.get(storefrontFeature.id);
    expect(cleared?.tags).toBeUndefined();

    await server.close();
  });

  it('delete_feature removes the feature from the repository', async () => {
    const { client, server, repo } = await setup();
    const result = await client.callTool({
      name: 'delete_feature',
      arguments: { featureId: storefrontFeature.id }
    });
    expect((result as { isError?: boolean }).isError).toBeFalsy();
    expect(await repo.get(storefrontFeature.id)).toBeNull();
    await server.close();
  });

  it('add_surface + add_action + add_action_rule round-trip through the granular tools', async () => {
    const { client, server, repo } = await setup();

    // Seed an feature with no surfaces.
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Roundtrip', description: 'Roundtrip tool integration test.' }
      })
    ) as { id: string };

    // Add a surface (id will be 'test-id-1' since 'test-id-0' was used by create_feature).
    await client.callTool({
      name: 'add_surface',
      arguments: {
        featureId: created.id,
        name: 'Catalog',
        type: 'screen',
        description: 'Catalog screen for granular tool testing.'
      }
    });

    // Declare the state path the rule below depends on, so the reference-
    // integrity check has something to resolve `user.signedIn` against.
    await client.callTool({
      name: 'add_state_definition',
      arguments: {
        featureId: created.id,
        surfaceId: 'test-id-1',
        path: 'user.signedIn',
        type: 'boolean',
        defaultValue: false,
        description: 'Whether the current user is signed in.'
      }
    });

    // Add an action under that surface.
    await client.callTool({
      name: 'add_action',
      arguments: {
        featureId: created.id,
        surfaceId: 'test-id-1',
        name: 'Add to cart',
        intent: 'Append the focused product to the cart.'
      }
    });

    // Add a permission rule on that action.
    await client.callTool({
      name: 'add_action_rule',
      arguments: {
        featureId: created.id,
        surfaceId: 'test-id-1',
        actionId: 'test-id-3',
        rule: {
          category: 'permissions',
          condition: { left: 'user.signedIn', operator: 'is_false' },
          description: 'Blocks cart additions from signed-out users.',
          effect: {
            type: 'block_action',
            reason: 'Sign in to add to cart.',
            description: 'Rejects the add-to-cart action until the user signs in.'
          }
        }
      }
    });

    const persisted = await repo.get(created.id as never);
    expect(persisted?.surfaces).toHaveLength(1);
    const surface = persisted!.surfaces[0]!;
    expect(surface.name).toBe('Catalog');
    expect(surface.actions).toHaveLength(1);
    expect(surface.actions[0]?.rules).toHaveLength(1);
    expect(surface.actions[0]?.rules[0]?.category).toBe('permissions');
    await server.close();
  });

  it('add_surface/update_surface set and clear the presentation flag (granular + batch)', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Presentation flag', description: 'Presentation flag authoring test.' }
      })
    ) as { id: string };

    // Granular: born view-only...
    await client.callTool({
      name: 'add_surface',
      arguments: {
        featureId: created.id,
        name: 'Landing',
        type: 'screen',
        description: 'View-only landing screen.',
        presentation: true
      }
    });
    let persisted = await repo.get(created.id as never);
    const surfaceId = persisted!.surfaces[0]!.id;
    expect(persisted!.surfaces[0]!.presentation).toBe(true);

    // ...then re-included in scoring via presentation:false.
    await client.callTool({
      name: 'update_surface',
      arguments: { featureId: created.id, surfaceId, presentation: false }
    });
    persisted = await repo.get(created.id as never);
    expect(persisted!.surfaces[0]!.presentation).toBe(false);

    // Batch vocabulary: add flagged, clear it, and flip the granular one back.
    const batch = await client.callTool({
      name: 'apply_batch',
      arguments: {
        featureId: created.id,
        operations: [
          {
            kind: 'add_surface',
            ref: 'nav',
            name: 'Nav',
            type: 'screen',
            description: 'Presentation nav screen.',
            presentation: true
          },
          { kind: 'update_surface', surfaceRef: 'nav', presentation: false },
          { kind: 'update_surface', surfaceId, presentation: true }
        ]
      }
    });
    const ack = parseTextContent(batch) as { ok: true; refs: Record<string, string> };
    expect(ack.ok).toBe(true);
    persisted = await repo.get(created.id as never);
    expect(persisted!.surfaces.find((s) => s.id === ack.refs.nav)?.presentation).toBe(false);
    expect(persisted!.surfaces.find((s) => s.id === surfaceId)?.presentation).toBe(true);
    await server.close();
  });

  it('remove_surface_invariant returns a validation error when the feature would be invalid', async () => {
    const { client, server } = await setup();
    // The seed storefront feature already has surfaces; pick one and try to
    // remove an invariant from it that does not exist. The transform is a no-op
    // so the resulting feature is still valid; this just exercises the path.
    const result = await client.callTool({
      name: 'remove_surface_invariant',
      arguments: {
        featureId: storefrontFeature.id,
        surfaceId: storefrontFeature.surfaces[0]!.id,
        invariantId: 'does-not-exist'
      }
    });
    expect((result as { isError?: boolean }).isError).toBeFalsy();
    await server.close();
  });

  it('save_feature rejects an feature with duplicate surface ids', async () => {
    const { client, server } = await setup();
    const broken = {
      ...storefrontFeature,
      surfaces: [
        ...storefrontFeature.surfaces,
        { ...storefrontFeature.surfaces[0]! } // same id twice
      ]
    };
    const result = await client.callTool({
      name: 'save_feature',
      arguments: { feature: broken }
    });
    const r = result as { isError: boolean; content: { text: string }[] };
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toMatch(/duplicate surface/i);
    await server.close();
  });

  it('apply_batch creates surface + action + rule in one call using named refs', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Batch demo', description: 'Batch operation integration test.' }
      })
    ) as { id: string };

    const result = await client.callTool({
      name: 'apply_batch',
      arguments: {
        featureId: created.id,
        operations: [
          {
            kind: 'add_surface',
            ref: 'shop',
            name: 'Shop',
            type: 'screen',
            description: 'Shop screen for batch operation testing.'
          },
          // apply_batch now runs reference-integrity validation (paths must be
          // declared on the surface they're referenced from). Declare the
          // path the rule reads from before the rule itself.
          {
            kind: 'add_state_definition',
            surfaceRef: 'shop',
            path: 'user.signedIn',
            type: 'boolean',
            defaultValue: false,
            description: 'Whether the current user is signed in.'
          },
          {
            kind: 'add_action',
            ref: 'addToCart',
            surfaceRef: 'shop',
            name: 'Add to cart',
            intent: 'Append focused product to cart.'
          },
          {
            kind: 'add_action_rule',
            surfaceRef: 'shop',
            actionRef: 'addToCart',
            rule: {
              category: 'permissions',
              condition: { left: 'user.signedIn', operator: 'is_false' },
              description: 'Blocks cart additions from signed-out users.',
              effect: {
                type: 'block_action',
                reason: 'Sign in to add to cart.',
                description: 'Rejects the add-to-cart action until sign-in.'
              }
            }
          }
        ]
      }
    });

    const ack = parseTextContent(result) as {
      ok: true;
      featureId: string;
      appliedCount: number;
      refs: Record<string, string>;
    };
    expect(ack.ok).toBe(true);
    expect(ack.appliedCount).toBe(4);
    expect(Object.keys(ack.refs).sort()).toEqual(['addToCart', 'shop']);

    const persisted = await repo.get(created.id as never);
    expect(persisted?.surfaces).toHaveLength(1);
    const surface = persisted!.surfaces[0]!;
    expect(surface.name).toBe('Shop');
    expect(surface.id).toBe(ack.refs.shop);
    expect(surface.actions).toHaveLength(1);
    expect(surface.actions[0]?.id).toBe(ack.refs.addToCart);
    expect(surface.actions[0]?.rules).toHaveLength(1);
    expect(surface.actions[0]?.rules[0]?.category).toBe('permissions');
    await server.close();
  });

  it('apply_batch is atomic. Bad op rolls back the whole batch', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Atomic test', description: 'Verifies failed batches roll back.' }
      })
    ) as { id: string };
    const before = await repo.get(created.id as never);

    const result = await client.callTool({
      name: 'apply_batch',
      arguments: {
        featureId: created.id,
        operations: [
          {
            kind: 'add_surface',
            ref: 's1',
            name: 'S1',
            type: 'screen',
            description: 'Surface created before the failing operation.'
          },
          { kind: 'add_action', surfaceRef: 'unknownRef', name: 'oops', intent: 'fail' }
        ]
      }
    });
    const r = result as { isError: boolean; content: { text: string }[] };
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toMatch(/unknownRef/);

    const after = await repo.get(created.id as never);
    expect(after?.updatedAt).toBe(before?.updatedAt);
    expect(after?.surfaces).toHaveLength(0);
    await server.close();
  });

  it('apply_batch rejects a condition-less surface invariant instead of persisting it (the vanish bug)', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: {
          name: 'Vanish repro',
          description: 'A condition-less invariant must never reach disk.'
        }
      })
    ) as { id: string };

    const surfaceAck = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            {
              kind: 'add_surface',
              ref: 'tasks',
              name: 'Tasks',
              type: 'screen',
              description: 'Where tasks are managed.'
            }
          ]
        }
      })
    ) as { refs: Record<string, string> };
    const surfaceId = surfaceAck.refs.tasks!;

    // The exact malformed op from the bug report: a description but no
    // condition (nor name / message). It used to persist as { id, description }
    // and crash the loader on the next cold read, silently evicting the whole
    // feature. It must now be rejected at write time.
    const result = await client.callTool({
      name: 'apply_batch',
      arguments: {
        featureId: created.id,
        operations: [
          {
            kind: 'add_surface_invariant',
            surfaceId,
            description: 'A task always has a non-empty title.'
          }
        ]
      }
    });
    const r = parseTextContent(result) as {
      ok: boolean;
      validation?: { valid: boolean; errors?: string[] };
    };
    expect(r.ok).toBe(false);
    expect(r.validation?.errors?.some((e) => e.includes('missing a condition'))).toBe(true);

    // The poison never reached disk: the surface has no invariants and the
    // feature still resolves on a fresh read.
    const persisted = await repo.get(created.id as never);
    expect(persisted?.surfaces[0]?.invariants ?? []).toHaveLength(0);
    await server.close();
  });

  it('apply_batch dryRun deep-validates rule shapes instead of reporting valid:true', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: {
          name: 'Shape gate',
          description: 'Malformed rules must fail the dry run, not just later.'
        }
      })
    ) as { id: string };

    const scaffold = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            {
              kind: 'add_surface',
              ref: 'cart',
              name: 'Cart',
              type: 'screen',
              description: 'Where the cart is shown.'
            },
            {
              kind: 'add_state_definition',
              surfaceRef: 'cart',
              path: 'cart.itemCount',
              type: 'number',
              defaultValue: 0,
              description: 'How many items are in the cart.'
            },
            {
              kind: 'add_action',
              ref: 'checkout',
              surfaceRef: 'cart',
              name: 'Checkout',
              intent: 'pay for the cart'
            }
          ]
        }
      })
    ) as { refs: Record<string, string> };

    // Batch ops are an untyped record, so Zod never sees this condition. The
    // operator "gte" is not in the runtime vocabulary: the evaluator would fall
    // through to `false` and the rule would silently never fire.
    const malformed = {
      kind: 'add_action_rule',
      surfaceRef: 'cart',
      actionId: scaffold.refs.checkout,
      category: 'validation',
      description: 'Cart must not be empty.',
      condition: { left: 'cart.itemCount', operator: 'gte', right: 1 },
      effect: { type: 'block_action', reason: 'Cart is empty', description: 'Stop.' }
    };

    const dry = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          dryRun: true,
          operations: [{ ...malformed, surfaceId: scaffold.refs.cart, surfaceRef: undefined }]
        }
      })
    ) as { ok: boolean; validation?: { valid: boolean; errors?: string[] } };
    expect(dry.ok).toBe(false);
    expect(dry.validation?.errors?.some((e) => e.includes('unknown operator "gte"'))).toBe(true);

    // And the same batch is refused on commit, so dry-run and write agree.
    const written = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [{ ...malformed, surfaceId: scaffold.refs.cart, surfaceRef: undefined }]
        }
      })
    ) as { ok: boolean };
    expect(written.ok).toBe(false);
    const persisted = await repo.get(created.id as never);
    expect(persisted?.surfaces[0]?.actions[0]?.rules ?? []).toHaveLength(0);
    await server.close();
  });

  it('apply_batch resolves sharedWith entries through refs created earlier in the batch', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: {
          name: 'Shared state refs',
          description: 'Verifies same-batch shared state reference resolution.'
        }
      })
    ) as { id: string };

    const result = await client.callTool({
      name: 'apply_batch',
      arguments: {
        featureId: created.id,
        operations: [
          {
            kind: 'add_surface',
            ref: 'entry',
            name: 'Entry',
            type: 'screen',
            description: 'Entry screen that owns the shared state.'
          },
          {
            kind: 'add_surface',
            ref: 'results',
            name: 'Results',
            type: 'screen',
            description: 'Results screen that shares the state.'
          },
          {
            kind: 'add_state_definition',
            surfaceRef: 'entry',
            path: 'audit.status',
            type: 'enum',
            defaultValue: 'idle',
            enumValues: ['idle', 'running', 'done'],
            description: 'Current audit workflow status.',
            sharedWith: ['results']
          }
        ]
      }
    });

    const ack = parseTextContent(result) as { refs: Record<string, string> };
    const persisted = await repo.get(created.id as never);
    const state = persisted?.surfaces[0]?.stateDefinitions[0];
    expect(state?.sharedWith).toEqual([ack.refs.results]);
    await server.close();
  });

  it('apply_batch dryRun validates and scores without saving', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Dry run demo', description: 'Validates dry-run batch behavior.' }
      })
    ) as { id: string };

    const before = await repo.get(created.id as never);
    const result = await client.callTool({
      name: 'apply_batch',
      arguments: {
        featureId: created.id,
        dryRun: true,
        operations: [
          {
            kind: 'add_surface',
            ref: 'screen',
            name: 'Screen',
            type: 'screen',
            description: 'Screen used by the dry-run action.'
          },
          {
            kind: 'add_action',
            ref: 'go',
            surfaceRef: 'screen',
            name: 'Go',
            intent: 'Run the action.'
          },
          {
            kind: 'add_effect',
            surfaceRef: 'screen',
            actionRef: 'go',
            effect: {
              type: 'show_message',
              message: 'Done',
              description: 'Shows completion feedback after the action runs.'
            }
          }
        ]
      }
    });

    const output = parseTextContent(result) as {
      ok: true;
      dryRun: true;
      refs: Record<string, string>;
      validation: { valid: true };
      maturity: { percentage: number };
    };
    expect(output.ok).toBe(true);
    expect(output.dryRun).toBe(true);
    expect(output.validation.valid).toBe(true);
    expect(output.maturity.percentage).toBeGreaterThan(0);
    expect(Object.keys(output.refs).sort()).toEqual(['go', 'screen']);

    const after = await repo.get(created.id as never);
    expect(after).toEqual(before);
    await server.close();
  });

  it('apply_batch dryRun returns a commitToken that commits the batch without resending ops', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Commit token', description: 'Validates dry-run commit tokens.' }
      })
    ) as { id: string };

    const dry = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          dryRun: true,
          operations: [
            {
              kind: 'add_surface',
              ref: 'screen',
              name: 'Screen',
              type: 'screen',
              description: 'Screen used by the commit-token test.'
            },
            {
              kind: 'add_action',
              ref: 'go',
              surfaceRef: 'screen',
              name: 'Go',
              intent: 'Run the action.'
            }
          ]
        }
      })
    ) as { ok: boolean; dryRun: true; commitToken?: string };
    expect(dry.ok).toBe(true);
    expect(typeof dry.commitToken).toBe('string');
    // The dry-run saved nothing.
    expect((await repo.get(created.id as never))?.surfaces).toHaveLength(0);

    // Commit with ONLY the token — no operations, no featureId resent.
    const committed = parseTextContent(
      await client.callTool({ name: 'apply_batch', arguments: { commit: dry.commitToken } })
    ) as { ok: boolean; committed?: boolean; appliedCount: number };
    expect(committed.ok).toBe(true);
    expect(committed.committed).toBe(true);
    expect(committed.appliedCount).toBe(2);

    const persisted = await repo.get(created.id as never);
    expect(persisted?.surfaces).toHaveLength(1);
    expect(persisted?.surfaces[0]?.actions).toHaveLength(1);

    // Tokens are single-use: replaying the same token now fails.
    const replay = await client.callTool({
      name: 'apply_batch',
      arguments: { commit: dry.commitToken }
    });
    const rr = replay as { isError: boolean; content: { text: string }[] };
    expect(rr.isError).toBe(true);
    expect(rr.content[0]?.text).toMatch(/dryRun/);
    await server.close();
  });

  it('apply_batch commit by token keeps the ids the dry run returned', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Stable refs', description: 'Validates dry-run ids survive the commit.' }
      })
    ) as { id: string };
    const operations = [
      {
        kind: 'add_surface',
        ref: 'screen',
        name: 'Screen',
        type: 'screen',
        description: 'Screen used by the stable-refs test.'
      },
      { kind: 'add_action', ref: 'go', surfaceRef: 'screen', name: 'Go', intent: 'Run the action.' }
    ];
    type BatchResult = { ok: boolean; refs: Record<string, string>; commitToken?: string };
    const dryRun = async (): Promise<BatchResult> =>
      parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: { featureId: created.id, dryRun: true, operations }
        })
      ) as BatchResult;

    const dry = await dryRun();
    expect(dry.ok).toBe(true);

    // A second dry run of the same ops is a new proposal: it mints new ids.
    const again = await dryRun();
    expect(again.refs.screen).not.toBe(dry.refs.screen);
    expect(again.refs.go).not.toBe(dry.refs.go);

    // Committing the FIRST token saves the ids the first dry run announced,
    // even though the generator has moved on since.
    const committed = parseTextContent(
      await client.callTool({ name: 'apply_batch', arguments: { commit: dry.commitToken } })
    ) as BatchResult;
    expect(committed.ok).toBe(true);
    expect(committed.refs).toEqual(dry.refs);

    const persisted = await repo.get(created.id as never);
    expect(String(persisted?.surfaces[0]?.id)).toBe(dry.refs.screen);
    expect(String(persisted?.surfaces[0]?.actions[0]?.id)).toBe(dry.refs.go);
    await server.close();
  });

  it('apply_batch commit re-mints only a dry-run id the feature gained in between', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Taken id', description: 'Validates the replay collision fallback.' }
      })
    ) as { id: string };
    type BatchResult = { ok: boolean; refs: Record<string, string>; commitToken?: string };
    const dry = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          dryRun: true,
          operations: [
            {
              kind: 'add_surface',
              ref: 'screen',
              name: 'Screen',
              type: 'screen',
              description: 'Screen used by the collision test.'
            },
            { kind: 'add_action', ref: 'go', surfaceRef: 'screen', name: 'Go', intent: 'Run it.' }
          ]
        }
      })
    ) as BatchResult;

    // Someone else lands a surface carrying the very id the dry run announced.
    const current = (await repo.get(created.id as never))!;
    await repo.save({
      ...current,
      surfaces: [
        {
          id: dry.refs.screen as never,
          name: 'Intruder',
          type: 'screen',
          description: 'Saved between the dry run and the commit.',
          stateDefinitions: [],
          actions: [],
          rules: [],
          invariants: [],
          transitions: []
        }
      ]
    });

    const committed = parseTextContent(
      await client.callTool({ name: 'apply_batch', arguments: { commit: dry.commitToken } })
    ) as BatchResult;
    expect(committed.ok).toBe(true);
    // The taken slot gets a fresh id; the slot after it still replays.
    expect(committed.refs.screen).not.toBe(dry.refs.screen);
    expect(committed.refs.go).toBe(dry.refs.go);

    const surfaceIds = (await repo.get(created.id as never))!.surfaces.map((s) => String(s.id));
    expect(new Set(surfaceIds).size).toBe(2);
    await server.close();
  });

  it('apply_batch rejects a bogus commit token with a re-run-the-dry-run hint', async () => {
    const { client, server } = await setup();
    const result = await client.callTool({
      name: 'apply_batch',
      arguments: { commit: 'not-a-real-token' }
    });
    const r = result as { isError: boolean; content: { text: string }[] };
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toMatch(/dryRun/);
    expect(r.content[0]?.text).toMatch(/Unknown or expired/i);
    await server.close();
  });

  it('apply_batch dryRun reports typed default suggestions without saving', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: {
          name: 'Bad defaults',
          description: 'Validates default value type suggestions.'
        }
      })
    ) as { id: string };

    const result = await client.callTool({
      name: 'apply_batch',
      arguments: {
        featureId: created.id,
        dryRun: true,
        operations: [
          {
            kind: 'add_surface',
            ref: 'screen',
            name: 'Screen',
            type: 'screen',
            description: 'Screen used by the invalid default test.'
          },
          {
            kind: 'add_state_definition',
            surfaceRef: 'screen',
            path: 'app.isReady',
            type: 'boolean',
            defaultValue: 'false',
            description: 'Whether the application is ready.'
          }
        ]
      }
    });

    const output = parseTextContent(result) as {
      ok: false;
      validation: { valid: false; errors: readonly string[] };
      maturity: null;
    };
    expect(output.ok).toBe(false);
    expect(output.validation.valid).toBe(false);
    expect(output.validation.errors.join('\n')).toContain('Use false instead of "false"');
    expect(output.maturity).toBeNull();

    const persisted = await repo.get(created.id as never);
    expect(persisted?.surfaces).toHaveLength(0);
    await server.close();
  });

  it('apply_batch folds an int type synonym onto number so a counter default of 0 is valid', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Counter', description: 'A feature with an integer counter.' }
      })
    ) as { id: string };

    const result = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            {
              kind: 'add_surface',
              ref: 'screen',
              name: 'Screen',
              type: 'screen',
              description: 'Screen holding the counter.'
            },
            {
              kind: 'add_state_definition',
              surfaceRef: 'screen',
              path: 'counter.value',
              type: 'int',
              defaultValue: 0,
              description: 'How many times the counter has advanced.'
            }
          ]
        }
      })
    ) as { ok: boolean };
    expect(result.ok).toBe(true);

    const persisted = await repo.get(created.id as never);
    // The `int` synonym is folded to the canonical `number` type.
    expect(persisted?.surfaces[0]?.stateDefinitions[0]?.type).toBe('number');
    expect(persisted?.surfaces[0]?.stateDefinitions[0]?.defaultValue).toBe(0);
    await server.close();
  });

  it('folds an int parameter type the same way it folds an int state type', async () => {
    // Parameters took the six canonical types alone, so `type:"int"` bounced off
    // the Zod enum while the identical value worked on a state path. A real
    // build modelled its integer inputs as states with `add` expressions to get
    // around it, which is a worse model written to satisfy a validator.
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Basket', description: 'Holds a quantity the caller supplies.' }
      })
    ) as { id: string };

    const result = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            {
              kind: 'add_surface',
              ref: 'screen',
              name: 'Screen',
              type: 'screen',
              description: 'Screen holding the basket.'
            },
            {
              kind: 'add_action',
              ref: 'add',
              surfaceRef: 'screen',
              name: 'Add lines',
              intent: 'Add a number of lines to the basket.',
              description: 'Adds a number of lines to the basket.'
            },
            {
              kind: 'add_parameter',
              surfaceRef: 'screen',
              actionRef: 'add',
              name: 'quantity',
              type: 'int',
              required: true,
              defaultValue: 0,
              description: 'How many lines to add.'
            }
          ]
        }
      })
    ) as { ok: boolean };
    expect(result.ok).toBe(true);

    const persisted = await repo.get(created.id as never);
    const parameter = persisted?.surfaces[0]?.actions[0]?.parameters[0];
    expect(parameter?.type).toBe('number');
    expect(parameter?.defaultValue).toBe(0);
    await server.close();
  });

  it('reports a clear error when a scenario expectedAssertion omits its path', async () => {
    const { client, server } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Assert shape', description: 'Validates assertion shape errors.' }
      })
    ) as { id: string };

    const result = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          dryRun: true,
          operations: [
            {
              kind: 'add_surface',
              ref: 'screen',
              name: 'Screen',
              type: 'screen',
              description: 'Screen used by the assertion-shape test.'
            },
            {
              kind: 'add_action',
              ref: 'act',
              surfaceRef: 'screen',
              name: 'Do It',
              intent: 'Perform the action under test.'
            },
            {
              kind: 'add_scenario',
              surfaceRef: 'screen',
              actionRef: 'act',
              name: 'Bad assertion',
              description: 'Uses the rule-condition shape by mistake.',
              expectedStatus: 'success',
              // Wrong shape: rule-condition {left, operator, right} instead of
              // {path, operator, value, description}. `path` ends up undefined.
              expectedAssertions: [{ left: 'counter.value', operator: 'equals', right: 0 }]
            }
          ]
        }
      })
    ) as { ok: boolean; validation: { valid: boolean; errors: readonly string[] } };
    expect(result.ok).toBe(false);
    expect(result.validation.errors.join('\n')).toContain('is missing a "path"');
    await server.close();
  });

  it('takes actionRef inside a scenario step, for an action minted in the same batch', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Flow', description: 'Validates step refs in one batch.' }
      })
    ) as { id: string };

    const result = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            { kind: 'add_surface', ref: 'screen', name: 'Screen', type: 'screen', description: 'Screen carrying the flow.' },
            { kind: 'add_action', ref: 'first', surfaceRef: 'screen', name: 'Open', intent: 'Open the basket.' },
            { kind: 'add_action', ref: 'second', surfaceRef: 'screen', name: 'Pay', intent: 'Pay the basket.' },
            {
              kind: 'add_scenario',
              surfaceRef: 'screen',
              actionRef: 'second',
              name: 'Open then pay',
              description: 'Replays the opening step before paying.',
              expectedStatus: 'success',
              steps: [{ actionRef: 'first', surfaceRef: 'screen', description: 'Open the basket first.' }]
            }
          ]
        }
      })
    ) as { ok: boolean; refs: Record<string, string> };
    expect(result.ok).toBe(true);

    const persisted = await repo.get(created.id as never);
    const step = persisted?.surfaces[0]?.actions[1]?.scenarios[0]?.steps?.[0];
    expect(step?.actionId).toBe(result.refs.first);
    expect(step?.surfaceId).toBe(result.refs.screen);
    await server.close();
  });

  it('wires a declared emittedEvent so it fires: the handler cascades', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Emits', description: 'Validates that a declaration emits.' }
      })
    ) as { id: string };

    const result = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            { kind: 'add_surface', ref: 'screen', name: 'Screen', type: 'screen', description: 'Screen carrying the emitter.' },
            { kind: 'add_event', name: 'basket.opened', description: 'The basket was opened.' },
            {
              kind: 'add_action',
              ref: 'open',
              surfaceRef: 'screen',
              name: 'Open',
              intent: 'Open the basket.',
              emittedEvents: ['basket.opened']
            }
          ]
        }
      })
    ) as { ok: boolean };
    expect(result.ok).toBe(true);

    const persisted = await repo.get(created.id as never);
    const effects = persisted?.surfaces[0]?.actions[0]?.effects ?? [];
    expect(effects.filter((e) => e.type === 'emit_event' && String(e.event) === 'basket.opened')).toHaveLength(1);
    await server.close();
  });

  describe('get_spec_gaps', () => {
    type Gap = {
      severity: 'critical' | 'recommended';
      entityType: 'feature' | 'surface' | 'action';
      entityId: string;
      entityName: string;
      reason: string;
      suggestedFix: string;
    };

    const callGaps = async (client: Client, featureId: string): Promise<readonly Gap[]> => {
      const result = await client.callTool({
        name: 'get_spec_gaps',
        arguments: { featureId }
      });
      return (parseTextContent(result) as { gaps: readonly Gap[] }).gaps;
    };

    it('flags every expectedActions entry without a matching Action as critical', async () => {
      const { client, server } = await setup();
      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: {
            name: 'Dashboard',
            description: 'Feature used to verify expected action gaps.'
          }
        })
      ) as { id: string };

      await client.callTool({
        name: 'set_expected_actions',
        arguments: {
          featureId: created.id,
          expectedActions: ['filter results', 'detail view']
        }
      });

      const gaps = await callGaps(client, created.id);
      const expectedGaps = gaps.filter(
        (g) => g.severity === 'critical' && g.entityType === 'feature'
      );
      expect(expectedGaps.length).toBeGreaterThanOrEqual(2);
      const reasons = expectedGaps.map((g) => g.reason).join('|');
      expect(reasons).toMatch(/filter results/);
      expect(reasons).toMatch(/detail view/);
      await server.close();
    });

    it('flags a Surface with zero stateDefinitions as critical', async () => {
      const { client, server } = await setup();
      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: {
            name: 'Empty surface',
            description: 'Feature used to verify empty-surface gap detection.'
          }
        })
      ) as { id: string };

      const addedSurface = parseTextContent(
        await client.callTool({
          name: 'add_surface',
          arguments: {
            featureId: created.id,
            name: 'Catalog',
            type: 'screen',
            description: 'Catalog surface intentionally starts without state.'
          }
        })
      ) as { id: string };

      const gaps = await callGaps(client, created.id);
      const surfaceGaps = gaps.filter(
        (g) =>
          g.severity === 'critical' && g.entityType === 'surface' && g.entityId === addedSurface.id
      );
      expect(surfaceGaps).toHaveLength(1);
      expect(surfaceGaps[0]!.suggestedFix).toMatch(/state path/i);
      await server.close();
    });

    it('flags a destructive Action without a scenario as critical, and clears it once a scenario covers the path', async () => {
      const { client, server } = await setup();
      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: {
            name: 'Destructive',
            description: 'Feature used to verify destructive action gaps.'
          }
        })
      ) as { id: string };

      const surface = parseTextContent(
        await client.callTool({
          name: 'add_surface',
          arguments: {
            featureId: created.id,
            name: 'Account',
            type: 'screen',
            description: 'Account management screen for destructive action testing.'
          }
        })
      ) as { id: string };

      await client.callTool({
        name: 'add_state_definition',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          path: 'account.exists',
          type: 'boolean',
          defaultValue: true,
          description: 'Whether the account currently exists.'
        }
      });

      const action = parseTextContent(
        await client.callTool({
          name: 'add_action',
          arguments: {
            featureId: created.id,
            surfaceId: surface.id,
            name: 'Delete account',
            intent: 'Permanently destroy the account record.',
            roles: ['destructive']
          }
        })
      ) as { id: string };

      // Add a benign effect so the unrelated "no effects" critical gap goes away.
      await client.callTool({
        name: 'add_effect',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          actionId: action.id,
          effect: {
            type: 'show_message',
            message: 'Account deleted',
            tone: 'info',
            description: 'Confirms account deletion to the user.'
          }
        }
      });

      const before = await callGaps(client, created.id);
      const destructiveBefore = before.filter(
        (g) =>
          g.severity === 'critical' &&
          g.entityType === 'action' &&
          g.entityId === action.id &&
          /destructive/i.test(g.reason)
      );
      expect(destructiveBefore).toHaveLength(1);

      await client.callTool({
        name: 'add_scenario',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          actionId: action.id,
          name: 'Deletes an existing account',
          description: 'Covers the successful deletion path for an existing account.',
          stateOverrides: [{ path: 'account.exists', value: true }]
        }
      });

      const after = await callGaps(client, created.id);
      const destructiveAfter = after.filter(
        (g) =>
          g.entityType === 'action' && g.entityId === action.id && /destructive/i.test(g.reason)
      );
      expect(destructiveAfter).toHaveLength(0);
      await server.close();
    });

    it('flags an async Action whose only scenario covers the happy path as a recommended gap', async () => {
      const { client, server } = await setup();
      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: {
            name: 'Async',
            description: 'Feature used to verify async action gap detection.'
          }
        })
      ) as { id: string };

      const surface = parseTextContent(
        await client.callTool({
          name: 'add_surface',
          arguments: {
            featureId: created.id,
            name: 'Search',
            type: 'screen',
            description: 'Search screen that triggers asynchronous loading.'
          }
        })
      ) as { id: string };

      await client.callTool({
        name: 'add_state_definition',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          path: 'search.query',
          type: 'string',
          defaultValue: '',
          description: 'Search text entered by the user.'
        }
      });

      const action = parseTextContent(
        await client.callTool({
          name: 'add_action',
          arguments: {
            featureId: created.id,
            surfaceId: surface.id,
            name: 'Fetch results',
            intent: 'Hit the API and render results.',
            roles: ['async']
          }
        })
      ) as { id: string };

      await client.callTool({
        name: 'add_effect',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          actionId: action.id,
          effect: {
            type: 'show_message',
            message: 'Searching…',
            description: 'Shows that the search request has started.'
          }
        }
      });

      // Happy-path scenario only, no `loading` or `error` paths touched.
      await client.callTool({
        name: 'add_scenario',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          actionId: action.id,
          name: 'Returns results',
          description: 'Covers the successful search results path.',
          stateOverrides: [{ path: 'search.query', value: 'hat' }]
        }
      });

      const gaps = await callGaps(client, created.id);
      const asyncGap = gaps.filter(
        (g) =>
          g.severity === 'recommended' &&
          g.entityType === 'action' &&
          g.entityId === action.id &&
          /async/i.test(g.reason)
      );
      expect(asyncGap).toHaveLength(1);
      await server.close();
    });

    it('returns an empty gaps list once every critical and recommended gap is resolved', async () => {
      const { client, server } = await setup();
      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: {
            name: 'Complete',
            description: 'Feature used to verify a gap-free minimal model.'
          }
        })
      ) as { id: string };

      const surface = parseTextContent(
        await client.callTool({
          name: 'add_surface',
          arguments: {
            featureId: created.id,
            name: 'Main',
            type: 'screen',
            description: 'Main screen for the complete gap test.'
          }
        })
      ) as { id: string };

      await client.callTool({
        name: 'add_state_definition',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          path: 'main.ready',
          type: 'boolean',
          defaultValue: false,
          description: 'Whether the main prompt is ready.'
        }
      });

      const action = parseTextContent(
        await client.callTool({
          name: 'add_action',
          arguments: {
            featureId: created.id,
            surfaceId: surface.id,
            name: 'Acknowledge',
            intent: 'Acknowledge the prompt.'
          }
        })
      ) as { id: string };

      await client.callTool({
        name: 'add_effect',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          actionId: action.id,
          effect: {
            type: 'show_message',
            message: 'Acknowledged',
            description: 'Shows acknowledgement feedback to the user.'
          }
        }
      });

      // A scenario that runs the action successfully, so no branch of it is
      // left without one.
      await client.callTool({
        name: 'add_scenario',
        arguments: {
          featureId: created.id,
          surfaceId: surface.id,
          actionId: action.id,
          name: 'Acknowledges the prompt',
          description: 'Covers the successful acknowledgement.',
          expectedStatus: 'success'
        }
      });

      // Record an implementation status entry so the "no ImplementationStatus
      // entry" recommendation clears.
      await client.callTool({
        name: 'report_implementation_status',
        arguments: {
          featureId: created.id,
          actionId: action.id,
          foundEntities: [
            {
              entityType: 'action',
              entityId: action.id,
              locations: [{ file: 'src/Acknowledge.ts', line: 1 }]
            }
          ]
        }
      });

      const gaps = await callGaps(client, created.id);
      expect(gaps).toEqual([]);
      await server.close();
    });
  });

  it('dry_run_simulate runs the deterministic simulator and returns the result', async () => {
    const { client, server } = await setup();
    const result = await client.callTool({
      name: 'dry_run_simulate',
      arguments: {
        featureId: storefrontFeature.id,
        surfaceId: 'seed-shop-catalog',
        actionId: 'seed-shop-cap-add-to-cart',
        snapshot: { product: { stock: 0 }, cart: { itemCount: 0, subtotal: 0 } },
        parameters: { quantity: 1 }
      }
    });
    const sim = parseTextContent(result) as { status: string };
    expect(sim.status).toBe('blocked');
    await server.close();
  });

  it('add_constant + update_constant + remove_constant round-trip through the repository', async () => {
    const { client, server, repo } = await setup();

    const added = parseTextContent(
      await client.callTool({
        name: 'add_constant',
        arguments: {
          featureId: storefrontFeature.id,
          name: 'freeShippingThreshold',
          description: 'Order subtotal above which shipping is free.',
          value: 50
        }
      })
    ) as { ok: true; id: string };
    expect(added.ok).toBe(true);

    const afterAdd = await repo.get(storefrontFeature.id);
    const constant = afterAdd?.constants?.find((c) => c.id === added.id);
    expect(constant?.name).toBe('freeShippingThreshold');
    expect(constant?.value).toBe(50);

    await client.callTool({
      name: 'update_constant',
      arguments: { featureId: storefrontFeature.id, constantId: added.id, value: 75 }
    });
    const afterUpdate = await repo.get(storefrontFeature.id);
    expect(afterUpdate?.constants?.find((c) => c.id === added.id)?.value).toBe(75);

    await client.callTool({
      name: 'remove_constant',
      arguments: { featureId: storefrontFeature.id, constantId: added.id }
    });
    const afterRemove = await repo.get(storefrontFeature.id);
    expect(afterRemove?.constants?.some((c) => c.id === added.id)).toBe(false);
    await server.close();
  });

  it('rejects an expression that references an undeclared constant, accepts it once declared', async () => {
    const { client, server } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Const refs', description: 'Verifies constant reference integrity.' }
      })
    ) as { id: string };

    // Build a surface + a boolean state + a rule whose condition compares the
    // state against a constant that does NOT exist yet. The batch must fail
    // reference integrity (dangling const), proving the write-time guard fires.
    const danglingBatch = {
      featureId: created.id,
      dryRun: true,
      operations: [
        {
          kind: 'add_surface',
          ref: 'main',
          name: 'Main',
          type: 'screen',
          description: 'Main screen for constant reference testing.'
        },
        {
          kind: 'add_state_definition',
          surfaceRef: 'main',
          path: 'cart.items',
          type: 'number',
          defaultValue: 0,
          description: 'Item count in the cart.'
        },
        {
          kind: 'add_action',
          ref: 'go',
          surfaceRef: 'main',
          name: 'Checkout',
          intent: 'Attempt checkout when the cart is under the cap.'
        },
        {
          kind: 'add_action_rule',
          surfaceRef: 'main',
          actionRef: 'go',
          rule: {
            category: 'permissions',
            condition: {
              left: 'cart.items',
              operator: 'greater_than',
              right: { kind: 'const', name: 'maxItems' }
            },
            description: 'Blocks checkout when the cart exceeds the maximum.',
            effect: {
              type: 'block_action',
              reason: 'Cart is over the maximum.',
              description: 'Rejects checkout above the cap.'
            }
          }
        }
      ]
    };

    const dangling = parseTextContent(
      await client.callTool({ name: 'apply_batch', arguments: danglingBatch })
    ) as { ok: boolean; validation: { valid: boolean; errors?: readonly string[] } };
    expect(dangling.ok).toBe(false);
    expect(dangling.validation.errors?.some((e) => /undeclared constant "maxItems"/.test(e))).toBe(
      true
    );

    // Now declare the constant in the same batch: the reference resolves and
    // validation passes.
    const withConstant = {
      ...danglingBatch,
      operations: [
        { kind: 'add_constant', name: 'maxItems', description: 'Maximum cart size.', value: 20 },
        ...danglingBatch.operations
      ]
    };
    const ok = parseTextContent(
      await client.callTool({ name: 'apply_batch', arguments: withConstant })
    ) as { ok: boolean };
    expect(ok.ok).toBe(true);
    await server.close();
  });

  it('add_action_rule accepts a list-mutation effect (append_to_list), not just the 6-type subset', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'List rule', description: 'Verifies rules can carry list effects.' }
      })
    ) as { id: string };

    // Surface + an array-typed state path + an action to hang the rule on.
    const batch = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            {
              kind: 'add_surface',
              ref: 'log',
              name: 'Log',
              type: 'screen',
              description: 'Screen that accumulates log entries.'
            },
            {
              kind: 'add_state_definition',
              surfaceRef: 'log',
              path: 'log.entries',
              type: 'array',
              defaultValue: [],
              description: 'Accumulated log entries.'
            },
            {
              kind: 'add_action',
              ref: 'record',
              surfaceRef: 'log',
              name: 'Record',
              intent: 'Append an entry to the log.'
            }
          ]
        }
      })
    ) as { ok: boolean; refs: Record<string, string> };
    expect(batch.ok).toBe(true);

    // The rule the 6-type allowlist used to reject.
    const result = await client.callTool({
      name: 'add_action_rule',
      arguments: {
        featureId: created.id,
        surfaceId: batch.refs.log,
        actionId: batch.refs.record,
        rule: {
          category: 'data',
          description: 'Always append an entry when the action runs.',
          effect: {
            type: 'append_to_list',
            path: 'log.entries',
            item: 'entry',
            description: 'Adds one entry to the log list.'
          }
        }
      }
    });
    const ack = parseTextContent(result) as { ok: true; id: string };
    expect(ack.ok).toBe(true);
    const persisted = await repo.get(created.id as never);
    const rule = persisted?.surfaces[0]?.actions[0]?.rules[0];
    expect((rule?.effect as { type?: string })?.type).toBe('append_to_list');
    await server.close();
  });

  it('add_effect onBlocked:true appends to onBlockedEffects, not the success-path effects', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Blocked fallback', description: 'Verifies onBlockedEffects authoring.' }
      })
    ) as { id: string };

    const batch = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            {
              kind: 'add_surface',
              ref: 'main',
              name: 'Main',
              type: 'screen',
              description: 'Main screen for the blocked-fallback test.'
            },
            {
              kind: 'add_action',
              ref: 'go',
              surfaceRef: 'main',
              name: 'Submit',
              intent: 'Submit the form.'
            }
          ]
        }
      })
    ) as { ok: boolean; refs: Record<string, string> };
    expect(batch.ok).toBe(true);

    const result = await client.callTool({
      name: 'add_effect',
      arguments: {
        featureId: created.id,
        surfaceId: batch.refs.main,
        actionId: batch.refs.go,
        onBlocked: true,
        effect: {
          type: 'show_message',
          message: 'Submission was blocked.',
          tone: 'warning',
          description: 'Tells the user their submission was rejected.'
        }
      }
    });
    const ack = parseTextContent(result) as { ok: true; id: string };
    expect(ack.ok).toBe(true);

    const action = (await repo.get(created.id as never))?.surfaces[0]?.actions[0];
    expect(action?.effects ?? []).toHaveLength(0);
    expect(action?.onBlockedEffects ?? []).toHaveLength(1);
    expect((action?.onBlockedEffects?.[0] as { type?: string })?.type).toBe('show_message');
    expect(action?.onBlockedEffects?.[0]?.id).toBe(ack.id);
    await server.close();
  });

  it('add_parameter persists a resourceId link to a declared resource', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: {
          name: 'Param resource',
          description: 'Verifies parameter resourceId authoring.'
        }
      })
    ) as { id: string };
    const batch = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            { kind: 'add_surface', ref: 's', name: 'S', type: 'screen', description: 'A screen.' },
            {
              kind: 'add_resource',
              ref: 'res',
              resource: {
                name: 'Users',
                description: 'User records store.',
                kind: 'relational_db',
                provider: 'postgres',
                scope: 'cloud',
                sensitivity: 'confidential',
                containsPii: true,
                accessMode: 'read_write'
              }
            },
            { kind: 'add_action', ref: 'a', surfaceRef: 's', name: 'Save', intent: 'Save input.' }
          ]
        }
      })
    ) as { refs: Record<string, string> };
    await client.callTool({
      name: 'add_parameter',
      arguments: {
        featureId: created.id,
        surfaceId: batch.refs.s,
        actionId: batch.refs.a,
        name: 'email',
        type: 'email',
        required: true,
        description: 'The user email being captured.',
        resourceId: batch.refs.res
      }
    });
    const param = (await repo.get(created.id as never))?.surfaces[0]?.actions[0]?.parameters[0];
    expect(param?.resourceId).toBe(batch.refs.res);
    await server.close();
  });

  it('rejects a parameter resourceId that does not resolve to a declared resource', async () => {
    const { client, server } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'Dangling res', description: 'Verifies dangling resourceId is caught.' }
      })
    ) as { id: string };
    const setup2 = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            { kind: 'add_surface', ref: 's', name: 'S', type: 'screen', description: 'A screen.' },
            { kind: 'add_action', ref: 'a', surfaceRef: 's', name: 'Save', intent: 'Save input.' }
          ]
        }
      })
    ) as { refs: Record<string, string> };
    const result = await client.callTool({
      name: 'add_parameter',
      arguments: {
        featureId: created.id,
        surfaceId: setup2.refs.s,
        actionId: setup2.refs.a,
        name: 'email',
        type: 'email',
        required: true,
        description: 'The user email being captured.',
        resourceId: 'ghost-resource'
      }
    });
    const r = result as { isError?: boolean; content: { text: string }[] };
    expect(r.content[0]?.text).toMatch(/resourceId "ghost-resource" does not resolve/);
    await server.close();
  });

  it('update_project sets and clears domainId', async () => {
    const { client, server } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_project',
        arguments: { name: 'Domained', description: 'Project for domainId authoring test.' }
      })
    ) as { id: string };

    await client.callTool({
      name: 'update_project',
      arguments: { projectId: created.id, domainId: 'dom-1' }
    });
    const withDomain = parseTextContent(
      await client.callTool({ name: 'get_project', arguments: { projectId: created.id } })
    ) as { domainId?: string };
    expect(withDomain.domainId).toBe('dom-1');

    await client.callTool({
      name: 'update_project',
      arguments: { projectId: created.id, domainId: null }
    });
    const cleared = parseTextContent(
      await client.callTool({ name: 'get_project', arguments: { projectId: created.id } })
    ) as { domainId?: string };
    expect(cleared.domainId).toBeUndefined();
    await server.close();
  });

  it('core features: declare, assign (at most one), group, and warn end-to-end', async () => {
    const { client, server } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_project',
        arguments: {
          name: 'Core FX',
          description: 'Project for core-feature authoring test.',
          features: [
            { name: 'Login', description: 'Sign-in flow.' },
            { name: 'Notes', description: 'Note taking.' }
          ]
        }
      })
    ) as { id: string; features: { name: string; id: string }[] };
    const loginId = created.features.find((f) => f.name === 'Login')!.id;

    // Declare a core feature (value normalized lowercase).
    const declared = parseTextContent(
      await client.callTool({
        name: 'declare_core_feature',
        arguments: { projectId: created.id, value: 'Auth', description: 'Sign-in and sessions.' }
      })
    ) as { coreFeatures: { value: string; description: string }[] };
    expect(declared.coreFeatures).toEqual([
      { value: 'auth', description: 'Sign-in and sessions.' }
    ]);

    // Assign, then re-assign: at most one core tag survives.
    await client.callTool({
      name: 'set_feature_core',
      arguments: { featureId: loginId, value: 'auth' }
    });
    const reassigned = parseTextContent(
      await client.callTool({
        name: 'set_feature_core',
        arguments: { featureId: loginId, value: 'billing' }
      })
    ) as { tags: { type: string; value: string }[] };
    expect(reassigned.tags.filter((t) => t.type === 'core')).toEqual([
      { type: 'core', value: 'billing' }
    ]);

    // Clear with null.
    const cleared = parseTextContent(
      await client.callTool({
        name: 'set_feature_core',
        arguments: { featureId: loginId, value: null }
      })
    ) as { tags: { type: string; value: string }[] };
    expect(cleared.tags.some((t) => t.type === 'core')).toBe(false);

    // Assign back to the declared value; the aggregate groups it, no warnings.
    await client.callTool({
      name: 'set_feature_core',
      arguments: { featureId: loginId, value: 'auth' }
    });
    const agg = parseTextContent(
      await client.callTool({ name: 'get_project_aggregate', arguments: { projectId: created.id } })
    ) as {
      coreFeatureGroups: { value: string; features: { name: string }[] }[];
      coreFeatureUncategorized: { name: string }[];
      coreFeatureWarnings: { kind: string }[];
    };
    expect(
      agg.coreFeatureGroups.find((g) => g.value === 'auth')?.features.map((f) => f.name)
    ).toEqual(['Login']);
    expect(agg.coreFeatureUncategorized.map((f) => f.name)).toEqual(['Notes']);
    expect(agg.coreFeatureWarnings).toEqual([]);

    // Removing the registry entry leaves the member tagged: a soft undeclared warning.
    await client.callTool({
      name: 'remove_core_feature',
      arguments: { projectId: created.id, value: 'auth' }
    });
    const agg2 = parseTextContent(
      await client.callTool({ name: 'get_project_aggregate', arguments: { projectId: created.id } })
    ) as { coreFeatures: unknown[]; coreFeatureWarnings: { kind: string }[] };
    expect(agg2.coreFeatures).toEqual([]);
    expect(agg2.coreFeatureWarnings.map((w) => w.kind)).toEqual(['undeclared']);

    await server.close();
  });

  it('add_transition with actionId lands on the action, not the surface', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: {
          name: 'Action transition',
          description: 'Verifies action-level transition authoring.'
        }
      })
    ) as { id: string };
    const batch = parseTextContent(
      await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId: created.id,
          operations: [
            {
              kind: 'add_surface',
              ref: 'home',
              name: 'Home',
              type: 'screen',
              description: 'Home screen.'
            },
            {
              kind: 'add_surface',
              ref: 'next',
              name: 'Next',
              type: 'screen',
              description: 'Next screen.'
            },
            {
              kind: 'add_action',
              ref: 'go',
              surfaceRef: 'home',
              name: 'Go',
              intent: 'Advance to Next.'
            }
          ]
        }
      })
    ) as { refs: Record<string, string> };

    const result = await client.callTool({
      name: 'add_transition',
      arguments: {
        featureId: created.id,
        surfaceId: batch.refs.home,
        actionId: batch.refs.go,
        target: batch.refs.next,
        description: 'Go advances the user to the Next screen.'
      }
    });
    const ack = parseTextContent(result) as { ok: true; id: string };
    expect(ack.ok).toBe(true);

    const persisted = await repo.get(created.id as never);
    const home = persisted?.surfaces.find((s) => s.id === batch.refs.home);
    const action = home?.actions[0];
    // Landed on the action's transitions[], not the surface's.
    expect(home?.transitions ?? []).toHaveLength(0);
    expect(action?.transitions ?? []).toHaveLength(1);
    expect(String(action?.transitions?.[0]?.target)).toBe(batch.refs.next);
    expect(action?.transitions?.[0]?.id).toBe(ack.id);
    await server.close();
  });

  it('create_project with features creates + attaches described features in one round-trip', async () => {
    const { client, server } = await setup();
    const result = await client.callTool({
      name: 'create_project',
      arguments: {
        name: 'Pinnacle',
        description: 'Outdoor trip planning project.',
        features: [
          { name: 'Trip Planner', description: 'Plan routes, dates, and itinerary steps.' },
          { name: 'Gear Locker', description: 'Track reusable equipment and packing needs.' }
        ]
      }
    });
    const ack = parseTextContent(result) as {
      ok: true;
      id: string;
      features?: readonly { name: string; id: string }[];
    };
    expect(ack.ok).toBe(true);
    expect(ack.features).toHaveLength(2);
    expect(ack.features?.[0]?.name).toBe('Trip Planner');
    expect(ack.features?.[1]?.name).toBe('Gear Locker');
    // Verify attachment: get_project returns featureIds containing both.
    const projectResult = await client.callTool({
      name: 'get_project',
      arguments: { projectId: ack.id }
    });
    const project = parseTextContent(projectResult) as { featureIds: readonly string[] };
    expect(project.featureIds).toHaveLength(2);
    expect(project.featureIds).toContain(ack.features?.[0]?.id);
    expect(project.featureIds).toContain(ack.features?.[1]?.id);
    await server.close();
  });

  it('list_features filters by projectId when provided', async () => {
    const { client, server } = await setup();
    // Project A has the seed feature attached + a new feature; Project B has a different feature.
    const newFeatureA = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'A-only', description: 'Feature only attached to Project A.' }
      })
    ) as { id: string };
    const newFeatureB = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: { name: 'B-only', description: 'Feature only attached to Project B.' }
      })
    ) as { id: string };
    const projectA = parseTextContent(
      await client.callTool({
        name: 'create_project',
        arguments: { name: 'A', description: 'Project A for filter testing.' }
      })
    ) as { id: string };
    const projectB = parseTextContent(
      await client.callTool({
        name: 'create_project',
        arguments: { name: 'B', description: 'Project B for filter testing.' }
      })
    ) as { id: string };
    await client.callTool({
      name: 'add_feature_to_project',
      arguments: { projectId: projectA.id, featureId: newFeatureA.id }
    });
    await client.callTool({
      name: 'add_feature_to_project',
      arguments: { projectId: projectB.id, featureId: newFeatureB.id }
    });
    // Filtered: only A's feature.
    const filtered = parseTextContent(
      await client.callTool({
        name: 'list_features',
        arguments: { projectId: projectA.id }
      })
    ) as readonly { id: string; name: string }[];
    expect(filtered.map((f) => f.name).sort()).toEqual(['A-only']);
    // Unfiltered: every feature in the repo (seed + both new).
    const all = parseTextContent(
      await client.callTool({ name: 'list_features', arguments: {} })
    ) as readonly { id: string }[];
    expect(all.length).toBeGreaterThanOrEqual(3);
    await server.close();
  });

  it('apply_batch returns a structured failure (not a thrown error) when validation fails', async () => {
    // Validation failure should land as `{ok:false, validation, refs}` so
    // the agent can introspect what would have been minted and iterate.
    // Previously the throw became a flat error string that lost the refs.
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: {
          name: 'Structured Failure Demo',
          description: 'Exercises structured validation failure behavior.'
        }
      })
    ) as { id: string };
    // Reference an undeclared state path so reference-integrity rejects.
    const result = await client.callTool({
      name: 'apply_batch',
      arguments: {
        featureId: created.id,
        operations: [
          {
            kind: 'add_surface',
            ref: 'home',
            name: 'Home',
            type: 'screen',
            description: 'Entry screen for the failure demo.'
          },
          {
            kind: 'add_action',
            ref: 'go',
            surfaceRef: 'home',
            name: 'Go',
            intent: 'Refs an undeclared path so validation fails.'
          },
          {
            kind: 'add_action_rule',
            surfaceRef: 'home',
            actionRef: 'go',
            rule: {
              category: 'permissions',
              condition: { left: 'undeclared.path', operator: 'is_true' },
              description: 'Blocks when an undeclared path is true.',
              effect: {
                type: 'block_action',
                reason: 'no',
                description: 'Rejects the action for the validation demo.'
              }
            }
          }
        ]
      }
    });
    const ack = parseTextContent(result) as {
      ok: boolean;
      appliedCount: number;
      refs: Record<string, string>;
      validation: { valid: boolean; errors?: readonly string[] };
      hint?: string;
    };
    expect(ack.ok).toBe(false);
    expect(ack.appliedCount).toBe(0);
    expect(ack.validation.valid).toBe(false);
    expect(ack.validation.errors).toBeDefined();
    expect(Object.keys(ack.refs).sort()).toEqual(['go', 'home']);
    expect(ack.hint).toMatch(/dryRun: true/);
    // Validation errors are op-attributed: each error referencing a freshly-
    // minted entity id gets prefixed with `op[N] (kind):` so the agent knows
    // exactly which op to fix on retry. The bad rule landed on op index 2.
    expect(ack.validation.errors?.some((e) => e.startsWith('op[2] (add_action_rule):'))).toBe(true);
    // Repository state is unchanged: the failed batch was rolled back.
    const persisted = await repo.get(created.id as never);
    expect(persisted?.surfaces).toEqual([]);
    await server.close();
  });

  it('apply_batch resolves expectedTransitionRef on add_scenario against same-batch refs', async () => {
    const { client, server, repo } = await setup();
    const created = parseTextContent(
      await client.callTool({
        name: 'create_feature',
        arguments: {
          name: 'Transition Ref Test',
          description: 'Verifies same-batch transition reference resolution.'
        }
      })
    ) as { id: string };
    const result = await client.callTool({
      name: 'apply_batch',
      arguments: {
        featureId: created.id,
        operations: [
          {
            kind: 'add_surface',
            ref: 'home',
            name: 'Home',
            type: 'screen',
            description: 'Starting screen for transition testing.'
          },
          {
            kind: 'add_surface',
            ref: 'next',
            name: 'Next',
            type: 'screen',
            description: 'Destination screen for transition testing.'
          },
          {
            kind: 'add_action',
            ref: 'go',
            surfaceRef: 'home',
            name: 'Go',
            intent: 'Move to the Next surface.'
          },
          {
            kind: 'add_effect',
            surfaceRef: 'home',
            actionRef: 'go',
            effect: {
              type: 'transition_surface',
              targetRef: 'next',
              description: 'Moves the user to the destination screen.'
            }
          },
          {
            kind: 'add_scenario',
            surfaceRef: 'home',
            actionRef: 'go',
            name: 'Lands on Next',
            description: 'Successful action should navigate to the Next screen.',
            expectedStatus: 'success',
            expectedTransitionRef: 'next'
          }
        ]
      }
    });
    const ack = parseTextContent(result) as {
      ok: true;
      refs: Record<string, string>;
    };
    expect(ack.ok).toBe(true);
    // The scenario's expectedTransition should now be the same surfaceId as
    // the "next" ref minted earlier in the batch.
    const persisted = await repo.get(created.id as never);
    const scenario = persisted?.surfaces[0]?.actions[0]?.scenarios?.[0];
    expect(scenario?.expectedTransition).toBe(ack.refs.next);
    await server.close();
  });
  describe('apply_batch scenarios block', () => {
    type ScenariosBlock = {
      scope: 'touched' | 'feature';
      run: number;
      passed: number;
      failed: readonly {
        scenarioId: string;
        name: string;
        surfaceId: string;
        actionId: string;
        actionName: string;
        expectedStatus: string | null;
        actualStatus: string;
        firstFailingStep?: number;
        reason: string;
      }[];
      truncated?: boolean;
    };
    type BatchAnswer = {
      ok: boolean;
      refs: Record<string, string>;
      scenarios?: ScenariosBlock;
      commitToken?: string;
      committed?: boolean;
    };

    // A counter with two actions, each carrying one scenario: Increment expects
    // count to land on 1, Reset expects it to land on 0.
    const counterFeature = async (client: Client) => {
      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: { name: 'Counter', description: 'A counter used to test batch answers.' }
        })
      ) as { id: string };
      const built = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId: created.id,
            operations: [
              {
                kind: 'add_surface',
                ref: 'screen',
                name: 'Counter screen',
                type: 'screen',
                description: 'Shows the counter.'
              },
              {
                kind: 'add_state_definition',
                ref: 'count',
                surfaceRef: 'screen',
                path: 'count',
                type: 'number',
                defaultValue: 0,
                description: 'The current count.'
              },
              {
                kind: 'add_action',
                ref: 'increment',
                surfaceRef: 'screen',
                name: 'Increment',
                intent: 'Add one to the count.'
              },
              {
                kind: 'add_effect',
                ref: 'plusOne',
                surfaceRef: 'screen',
                actionRef: 'increment',
                effect: {
                  type: 'set_state',
                  path: 'count',
                  value: {
                    kind: 'add',
                    left: { kind: 'state', path: 'count' },
                    right: { kind: 'literal', value: 1 }
                  },
                  description: 'Adds one to the count.'
                }
              },
              {
                kind: 'add_scenario',
                ref: 'incrementScenario',
                surfaceRef: 'screen',
                actionRef: 'increment',
                name: 'Count lands on one',
                description: 'Incrementing from zero yields one.',
                expectedStatus: 'success',
                expectedAssertions: [
                  {
                    path: 'count',
                    operator: 'equals',
                    value: 1,
                    description: 'The count is one.'
                  }
                ]
              },
              {
                kind: 'add_action',
                ref: 'reset',
                surfaceRef: 'screen',
                name: 'Reset',
                intent: 'Put the count back to zero.'
              },
              {
                kind: 'add_effect',
                surfaceRef: 'screen',
                actionRef: 'reset',
                effect: {
                  type: 'set_state',
                  path: 'count',
                  value: { kind: 'literal', value: 0 },
                  description: 'Puts the count back to zero.'
                }
              },
              {
                kind: 'add_scenario',
                ref: 'resetScenario',
                surfaceRef: 'screen',
                actionRef: 'reset',
                name: 'Count lands on zero',
                description: 'Resetting from seven yields zero.',
                stateOverrides: [{ path: 'count', value: 7 }],
                expectedStatus: 'success',
                expectedAssertions: [
                  {
                    path: 'count',
                    operator: 'equals',
                    value: 0,
                    description: 'The count is zero.'
                  }
                ]
              }
            ]
          }
        })
      ) as BatchAnswer;
      return { featureId: created.id, built };
    };

    // Increment now adds two, which its scenario (expecting one) no longer accepts.
    const breakIncrement = (refs: Record<string, string>) => ({
      kind: 'update_effect',
      surfaceId: refs.screen,
      actionId: refs.increment,
      effectId: refs.plusOne,
      patch: {
        value: {
          kind: 'add',
          left: { kind: 'state', path: 'count' },
          right: { kind: 'literal', value: 2 }
        }
      }
    });

    it('a direct apply that declares state runs the whole feature and reports it green', async () => {
      const { client, server } = await setup();
      const { built } = await counterFeature(client);
      expect(built.ok).toBe(true);
      expect(built.scenarios).toEqual({ scope: 'feature', run: 2, passed: 2, failed: [] });
      await server.close();
    });

    it('a dry run that breaks an expected value names the failing scenario, and nothing is saved', async () => {
      const { client, server, repo } = await setup();
      const { featureId, built } = await counterFeature(client);
      const before = await repo.get(featureId as never);

      const dry = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: { featureId, dryRun: true, operations: [breakIncrement(built.refs)] }
        })
      ) as BatchAnswer;

      // The batch is valid: a failing scenario is information, not a rejection.
      expect(dry.ok).toBe(true);
      expect(typeof dry.commitToken).toBe('string');
      expect(dry.scenarios).toEqual({
        scope: 'touched',
        run: 1,
        passed: 0,
        failed: [
          {
            scenarioId: built.refs.incrementScenario,
            name: 'Count lands on one',
            surfaceId: built.refs.screen,
            actionId: built.refs.increment,
            actionName: 'Increment',
            expectedStatus: 'success',
            actualStatus: 'success',
            reason: '1/1 assertion did not hold: count equals 1, read 2'
          }
        ]
      });
      expect(await repo.get(featureId as never)).toEqual(before);

      // The commit answers the same question about what it saves.
      const committed = parseTextContent(
        await client.callTool({ name: 'apply_batch', arguments: { commit: dry.commitToken } })
      ) as BatchAnswer;
      expect(committed.ok).toBe(true);
      expect(committed.committed).toBe(true);
      expect(committed.scenarios).toEqual(dry.scenarios);
      await server.close();
    });

    it("an untouched action's scenarios are not run", async () => {
      const { client, server } = await setup();
      const { featureId, built } = await counterFeature(client);

      // Only Reset is edited: Increment's scenario stays out of the run.
      const renamed = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            dryRun: true,
            operations: [
              {
                kind: 'update_action',
                surfaceId: built.refs.screen,
                actionId: built.refs.reset,
                intent: 'Put the count back to zero, whatever it was.'
              }
            ]
          }
        })
      ) as BatchAnswer;
      expect(renamed.scenarios).toEqual({ scope: 'touched', run: 1, passed: 1, failed: [] });

      // Prose alone touches no action at all.
      const prose = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            dryRun: true,
            operations: [{ kind: 'add_acceptance_criterion', title: 'The count never goes negative' }]
          }
        })
      ) as BatchAnswer;
      expect(prose.ok).toBe(true);
      expect(prose.scenarios).toEqual({ scope: 'touched', run: 0, passed: 0, failed: [] });
      await server.close();
    });

    it('a state-definition change runs the whole feature', async () => {
      const { client, server } = await setup();
      const { featureId, built } = await counterFeature(client);

      // Starting from 5, Increment lands on 6; Reset overrides its own start.
      const dry = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            dryRun: true,
            operations: [
              {
                kind: 'update_state_definition',
                surfaceId: built.refs.screen,
                stateDefinitionId: built.refs.count,
                defaultValue: 5
              }
            ]
          }
        })
      ) as BatchAnswer;
      expect(dry.ok).toBe(true);
      expect(dry.scenarios?.scope).toBe('feature');
      expect(dry.scenarios?.run).toBe(2);
      expect(dry.scenarios?.passed).toBe(1);
      expect(dry.scenarios?.failed.map((f) => f.name)).toEqual(['Count lands on one']);
      await server.close();
    });

    it('an invalid batch carries no scenarios block', async () => {
      const { client, server } = await setup();
      const { featureId, built } = await counterFeature(client);
      const dry = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            dryRun: true,
            operations: [
              {
                kind: 'add_effect',
                surfaceId: built.refs.screen,
                actionId: built.refs.increment,
                effect: { type: 'not_a_real_effect', description: 'Rejected by validation.' }
              }
            ]
          }
        })
      ) as BatchAnswer;
      expect(dry.ok).toBe(false);
      expect(dry.scenarios).toBeUndefined();
      await server.close();
    });
  });

  describe('apply_batch expectedUpdatedAt: refusing to overwrite what changed since it was read', () => {
    type Answer = {
      ok: boolean;
      conflict?: boolean;
      dryRun?: boolean;
      committed?: boolean;
      featureId?: string;
      expectedUpdatedAt?: string;
      currentUpdatedAt?: string;
      changedSince?: readonly string[];
      changedSinceTotal?: number;
      errors?: readonly string[];
      previousUpdatedAt?: string;
      updatedAt?: string;
      refs?: Record<string, string>;
      commitToken?: string;
    };

    // Every write needs its own stamp here: under the fixed clock of `setup` two
    // writers would stamp the feature identically and no conflict could be seen.
    const setupTicking = async () => {
      nextId = 0;
      const start = Date.parse('2026-05-09T00:00:00.000Z');
      let ticks = 0;
      const repo = new InMemoryFeatureRepository();
      const server = buildServer(repo, {
        ids: fixedIds,
        clock: () => new Date(start + 1000 * ticks++).toISOString()
      });
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: 'test-client', version: '0.0.0' });
      await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
      const batch = async (args: Record<string, unknown>) =>
        parseTextContent(await client.callTool({ name: 'apply_batch', arguments: args })) as Answer;

      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: { name: 'Footsteps', description: 'What a step sounds like.' }
        })
      ) as { id: string };
      const featureId = created.id;
      const built = await batch({
        featureId,
        operations: [
          { kind: 'add_surface', ref: 'shore', name: 'Shore', type: 'custom', description: 'Where the player walks.' },
          { kind: 'add_action', ref: 'step', surfaceRef: 'shore', name: 'Take a step', intent: 'The player takes one step.' }
        ]
      });
      expect(built.ok).toBe(true);
      const refs = built.refs!;

      // The other writer: adds a scenario to the action, with no guard of its own.
      const otherWriterAddsScenario = (name: string) =>
        batch({
          featureId,
          operations: [
            {
              kind: 'add_scenario',
              ref: 'theirs',
              surfaceId: refs.shore,
              actionId: refs.step,
              name,
              description: 'Authored by the other agent.'
            }
          ]
        });
      const rewriteIntent = (intent: string) => [
        { kind: 'update_action', surfaceId: refs.shore, actionId: refs.step, intent }
      ];
      const intentOf = async () =>
        (await repo.get(featureId as never))!.surfaces[0]!.actions[0]!.intent;

      return { client, server, repo, batch, featureId, refs, readAt: built.updatedAt!, otherWriterAddsScenario, rewriteIntent, intentOf };
    };

    it('direct apply: refuses, names what changed, applies nothing, then chains on the stamps it answers', async () => {
      const t = await setupTicking();
      const theirs = await t.otherWriterAddsScenario('Wading is louder');
      expect(theirs.ok).toBe(true);

      const refused = await t.batch({
        featureId: t.featureId,
        expectedUpdatedAt: t.readAt,
        operations: t.rewriteIntent('Overwritten blind.')
      });

      expect(refused).toMatchObject({
        ok: false,
        conflict: true,
        expectedUpdatedAt: t.readAt,
        currentUpdatedAt: theirs.updatedAt,
        // Only the scenario moved: the action it hangs under keeps its own stamp.
        changedSince: [`scenario:${theirs.refs!.theirs}`],
        changedSinceTotal: 1
      });
      expect(refused.errors).toHaveLength(1);
      expect(refused.errors![0]).toContain('re-read');
      expect(refused.errors![0]).toContain('rebase');
      expect(await t.intentOf()).toBe('The player takes one step.');
      expect((await t.repo.get(t.featureId as never))!.updatedAt).toBe(theirs.updatedAt);

      // Rebased on the current stamp, it lands, and says what it was applied on.
      const landed = await t.batch({
        featureId: t.featureId,
        expectedUpdatedAt: refused.currentUpdatedAt,
        operations: t.rewriteIntent('The player takes one careful step.')
      });
      expect(landed.ok).toBe(true);
      expect(landed.previousUpdatedAt).toBe(theirs.updatedAt);
      expect(Date.parse(landed.updatedAt!)).toBeGreaterThan(Date.parse(landed.previousUpdatedAt!));

      // Chained without a read in between.
      const chained = await t.batch({
        featureId: t.featureId,
        expectedUpdatedAt: landed.updatedAt,
        operations: t.rewriteIntent('The player takes one very careful step.')
      });
      expect(chained).toMatchObject({ ok: true, previousUpdatedAt: landed.updatedAt });
      await t.server.close();
    });

    it('without the argument nothing is checked, exactly as before', async () => {
      const t = await setupTicking();
      const theirs = await t.otherWriterAddsScenario('Wading is louder');

      const blind = await t.batch({ featureId: t.featureId, operations: t.rewriteIntent('Written blind.') });

      expect(blind.ok).toBe(true);
      expect(blind.conflict).toBeUndefined();
      expect(blind.previousUpdatedAt).toBe(theirs.updatedAt);
      expect(await t.intentOf()).toBe('Written blind.');
      await t.server.close();
    });

    it('dry run: refuses without a token, and a guarded dry run answers the stamp it ran on', async () => {
      const t = await setupTicking();
      const theirs = await t.otherWriterAddsScenario('Wading is louder');

      const refused = await t.batch({
        featureId: t.featureId,
        dryRun: true,
        expectedUpdatedAt: t.readAt,
        operations: t.rewriteIntent('Overwritten blind.')
      });
      expect(refused).toMatchObject({ ok: false, conflict: true, currentUpdatedAt: theirs.updatedAt });
      expect(refused.commitToken).toBeUndefined();
      expect(refused.dryRun).toBeUndefined();

      const fresh = await t.batch({
        featureId: t.featureId,
        dryRun: true,
        expectedUpdatedAt: theirs.updatedAt,
        operations: t.rewriteIntent('A careful step.')
      });
      expect(fresh).toMatchObject({
        ok: true,
        dryRun: true,
        // Nothing was saved, so both stamps are the one the feature still carries.
        previousUpdatedAt: theirs.updatedAt,
        updatedAt: theirs.updatedAt
      });
      expect(fresh.commitToken).toBeTruthy();
      expect(await t.intentOf()).toBe('The player takes one step.');
      await t.server.close();
    });

    it('commit by token: re-checks the stamp of its dry run, and an explicit stamp wins', async () => {
      const t = await setupTicking();
      const dry = await t.batch({
        featureId: t.featureId,
        dryRun: true,
        expectedUpdatedAt: t.readAt,
        operations: t.rewriteIntent('Committed later.')
      });
      expect(dry.commitToken).toBeTruthy();

      // Another writer slips in between the dry run and its commit.
      const theirs = await t.otherWriterAddsScenario('Wading is louder');
      const refused = await t.batch({ commit: dry.commitToken });
      expect(refused).toMatchObject({
        ok: false,
        conflict: true,
        expectedUpdatedAt: t.readAt,
        currentUpdatedAt: theirs.updatedAt,
        changedSince: [`scenario:${theirs.refs!.theirs}`]
      });
      expect(await t.intentOf()).toBe('The player takes one step.');
      // The token was consumed by the refusal, like by any other outcome.
      const again = (await t.client.callTool({
        name: 'apply_batch',
        arguments: { commit: dry.commitToken }
      })) as { isError?: boolean };
      expect(again.isError).toBe(true);

      // A caller that looked at what moved and still wants its batch says so:
      // the stamp passed with the commit replaces the one the token remembers.
      const second = await t.batch({
        featureId: t.featureId,
        dryRun: true,
        expectedUpdatedAt: theirs.updatedAt,
        operations: t.rewriteIntent('Committed after a look.')
      });
      const theirsAgain = await t.otherWriterAddsScenario('Mud muffles every step');
      const committed = await t.batch({
        commit: second.commitToken,
        expectedUpdatedAt: theirsAgain.updatedAt
      });
      expect(committed).toMatchObject({
        ok: true,
        committed: true,
        previousUpdatedAt: theirsAgain.updatedAt
      });
      expect(await t.intentOf()).toBe('Committed after a look.');

      // A token from an unguarded dry run commits as it always did.
      const unguarded = await t.batch({
        featureId: t.featureId,
        dryRun: true,
        operations: t.rewriteIntent('Unguarded.')
      });
      await t.otherWriterAddsScenario('Ice cracks under a run');
      expect(await t.batch({ commit: unguarded.commitToken })).toMatchObject({ ok: true, committed: true });
      await t.server.close();
    });
  });

  describe('one state declared differently by two features', () => {
    it('warns the batch that declares it, and each feature reports it in its gaps', async () => {
      const { client, server } = await setup();
      const project = parseTextContent(
        await client.callTool({
          name: 'create_project',
          arguments: {
            name: 'Shop',
            description: 'A small shop.',
            features: [
              { name: 'Orders', description: 'Taking orders.' },
              { name: 'Invoices', description: 'Billing them.' }
            ]
          }
        })
      ) as { features: readonly { id: string }[] };
      const [ordersId, invoicesId] = project.features.map((f) => f.id) as [string, string];
      const declare = (featureId: string, type: string, defaultValue: unknown) =>
        client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            operations: [
              { kind: 'add_surface', ref: 's', name: 'Screen', type: 'custom', description: 'Where it happens.' },
              {
                kind: 'add_state_definition',
                surfaceRef: 's',
                path: 'order.total',
                type,
                defaultValue,
                description: 'The amount of the order.'
              }
            ]
          }
        });
      const first = parseTextContent(await declare(ordersId, 'number', 0)) as { warnings?: string[] };
      expect(first.warnings ?? []).toEqual([]);
      const second = parseTextContent(await declare(invoicesId, 'string', '')) as {
        ok: boolean;
        warnings?: string[];
      };
      expect(second.ok).toBe(true);
      expect(second.warnings?.join(' ')).toContain('State "order.total" is declared with different kinds of value');

      for (const featureId of [ordersId, invoicesId]) {
        const gaps = parseTextContent(
          await client.callTool({ name: 'get_spec_gaps', arguments: { featureId } })
        ) as { gaps: readonly { code: string; severity: string }[] };
        expect(gaps.gaps).toContainEqual(
          expect.objectContaining({ code: 'state:declaration-type-mismatch', severity: 'critical' })
        );
      }
      await server.close();
    });
  });

  describe('apply_batch relatedElsewhere: what the batch touches in other features', () => {
    type Row = { kind: string; id: string; name: string };
    type Answer = {
      ok: boolean;
      refs?: Record<string, string>;
      relatedElsewhere?: {
        statePaths: readonly {
          path: string;
          features: readonly {
            featureId: string;
            featureName: string;
            declares: boolean;
            readBy: readonly Row[];
            writtenBy: readonly Row[];
          }[];
        }[];
        truncated?: boolean;
      };
    };

    // Two features of one project that both name `species.mix`: the reef
    // rebalances it, the fishery reads it and writes it back.
    const island = async (client: Client) => {
      const project = parseTextContent(
        await client.callTool({
          name: 'create_project',
          arguments: {
            name: 'Island',
            description: 'Life on an island.',
            features: [
              { name: 'Reef', description: 'What lives on the reef.' },
              { name: 'Fishery', description: 'What the village catches.' },
              { name: 'Weather', description: 'What the sky does.' }
            ]
          }
        })
      ) as { id: string; features: readonly { id: string }[] };
      const [reefId, fisheryId, weatherId] = project.features.map((f) => f.id) as [
        string,
        string,
        string
      ];
      const batch = async (featureId: string, operations: readonly unknown[], extra = {}) =>
        parseTextContent(
          await client.callTool({
            name: 'apply_batch',
            arguments: { featureId, operations, ...extra }
          })
        ) as Answer;

      const reef = await batch(reefId, [
        { kind: 'add_surface', ref: 'reef', name: 'Reef', type: 'custom', description: 'The reef itself.' },
        {
          kind: 'add_state_definition',
          ref: 'mix',
          surfaceRef: 'reef',
          path: 'species.mix',
          type: 'number',
          defaultValue: 50,
          description: 'How mixed the species are.'
        },
        {
          kind: 'add_action',
          ref: 'rebalance',
          surfaceRef: 'reef',
          name: 'Rebalance the reef',
          intent: 'Shift the species mix.'
        },
        {
          kind: 'add_effect',
          ref: 'shift',
          surfaceRef: 'reef',
          actionRef: 'rebalance',
          effect: {
            type: 'set_state',
            path: 'species.mix',
            value: { kind: 'literal', value: 60 },
            description: 'Sets the mix.'
          }
        }
      ]);
      expect(reef.ok).toBe(true);

      const fishery = await batch(fisheryId, [
        { kind: 'add_surface', ref: 'boat', name: 'Boat', type: 'custom', description: 'The fishing boat.' },
        {
          kind: 'add_state_definition',
          ref: 'mix',
          surfaceRef: 'boat',
          path: 'species.mix',
          type: 'number',
          defaultValue: 50,
          description: 'The mix the village fishes in.'
        },
        {
          kind: 'add_action',
          ref: 'cast',
          surfaceRef: 'boat',
          name: 'Cast a net',
          intent: 'Catch what swims by.',
          requiredStates: ['species.mix']
        },
        {
          kind: 'add_action',
          ref: 'restock',
          surfaceRef: 'boat',
          name: 'Restock the lagoon',
          intent: 'Put fish back.'
        },
        {
          kind: 'add_effect',
          ref: 'putBack',
          surfaceRef: 'boat',
          actionRef: 'restock',
          effect: {
            type: 'set_state',
            path: 'species.mix',
            value: { kind: 'literal', value: 55 },
            description: 'Puts the mix back up.'
          }
        },
        {
          kind: 'add_surface_rule',
          ref: 'guard',
          surfaceRef: 'boat',
          rule: {
            category: 'validation',
            description: 'No fishing below a viable mix',
            condition: { left: 'species.mix', operator: 'lower_than', right: 10 },
            effect: { type: 'block_action', reason: 'The lagoon is too thin.', description: 'Blocks the cast.' }
          }
        }
      ]);
      expect(fishery.ok).toBe(true);

      // A third feature of the same project that shares no path at all.
      const weather = await batch(weatherId, [
        { kind: 'add_surface', ref: 'sky', name: 'Sky', type: 'custom', description: 'The sky.' },
        {
          kind: 'add_state_definition',
          ref: 'wind',
          surfaceRef: 'sky',
          path: 'weather.wind',
          type: 'number',
          defaultValue: 0,
          description: 'How hard it blows.'
        }
      ]);
      expect(weather.ok).toBe(true);

      return { batch, reefId, fisheryId, reefRefs: reef.refs!, fisheryRefs: fishery.refs! };
    };

    it('names the other features that declare, read or write the paths the batch touched', async () => {
      const { client, server } = await setup();
      const t = await island(client);

      const answer = await t.batch(t.reefId, [
        {
          kind: 'update_effect',
          surfaceId: t.reefRefs.reef,
          actionId: t.reefRefs.rebalance,
          effectId: t.reefRefs.shift,
          patch: { value: { kind: 'literal', value: 70 } }
        }
      ]);

      expect(answer.ok).toBe(true);
      const related = answer.relatedElsewhere!;
      expect(related.truncated).toBeUndefined();
      expect(related.statePaths.map((p) => p.path)).toEqual(['species.mix']);
      const features = related.statePaths[0]!.features;
      // The fishery only: the weather feature shares no path, and the reef
      // itself is not its own neighbour.
      expect(features).toHaveLength(1);
      expect(features[0]).toMatchObject({
        featureId: t.fisheryId,
        featureName: 'Fishery',
        declares: true
      });
      expect(features[0]!.readBy).toEqual([
        { kind: 'action', id: t.fisheryRefs.cast, name: 'Cast a net' },
        { kind: 'surface_rule', id: t.fisheryRefs.guard, name: 'No fishing below a viable mix' }
      ]);
      expect(features[0]!.writtenBy).toEqual([
        { kind: 'action', id: t.fisheryRefs.restock, name: 'Restock the lagoon' }
      ]);
      await server.close();
    });

    it('says it in the dry run and in the commit, and leaves it out when no path is shared', async () => {
      const { client, server } = await setup();
      const t = await island(client);
      const touchTheMix = [
        {
          kind: 'update_effect',
          surfaceId: t.reefRefs.reef,
          actionId: t.reefRefs.rebalance,
          effectId: t.reefRefs.shift,
          patch: { value: { kind: 'literal', value: 80 } }
        }
      ];

      const dry = (await t.batch(t.reefId, touchTheMix, { dryRun: true })) as Answer & {
        commitToken: string;
      };
      expect(dry.ok).toBe(true);
      expect(dry.relatedElsewhere!.statePaths[0]!.path).toBe('species.mix');

      const committed = parseTextContent(
        await client.callTool({ name: 'apply_batch', arguments: { commit: dry.commitToken } })
      ) as Answer & { committed?: boolean };
      expect(committed).toMatchObject({ ok: true, committed: true });
      expect(committed.relatedElsewhere!.statePaths[0]!.features[0]!.featureId).toBe(t.fisheryId);

      // A change that involves no state path at all: nothing to relate.
      const described = await t.batch(t.reefId, [
        {
          kind: 'update_surface',
          surfaceId: t.reefRefs.reef,
          description: 'The reef itself, seen from the shore.'
        }
      ]);
      expect(described.ok).toBe(true);
      expect(described.relatedElsewhere).toBeUndefined();

      // Editing an action is another matter, prose or not: the paths it reads
      // and writes are what its neighbours share, and it was touched.
      const reworded = await t.batch(t.reefId, [
        {
          kind: 'update_action',
          surfaceId: t.reefRefs.reef,
          actionId: t.reefRefs.rebalance,
          intent: 'Shift the species mix, gently.'
        }
      ]);
      expect(reworded.relatedElsewhere!.statePaths.map((p) => p.path)).toEqual(['species.mix']);

      // A feature no project claims has no siblings, so no block either.
      const lone = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: { name: 'Lone', description: 'Belongs to no project.' }
        })
      ) as { id: string };
      const alone = await t.batch(lone.id, [
        { kind: 'add_surface', ref: 'only', name: 'Only', type: 'custom', description: 'The only surface.' },
        {
          kind: 'add_state_definition',
          ref: 'mix',
          surfaceRef: 'only',
          path: 'species.mix',
          type: 'number',
          defaultValue: 1,
          description: 'The same path, in no project.'
        }
      ]);
      expect(alone.ok).toBe(true);
      expect(alone.relatedElsewhere).toBeUndefined();
      await server.close();
    });
  });

  describe('action actor and no_feedback', () => {
    type Ack = { ok: boolean; id?: string; refs?: Record<string, string> };

    const sensorFeature = async (client: Client) => {
      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: { name: 'Sensors', description: 'Readings nobody taps.' }
        })
      ) as { id: string };
      const built = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId: created.id,
            operations: [
              {
                kind: 'add_surface',
                ref: 'hub',
                name: 'Hub',
                type: 'custom',
                description: 'Where readings arrive.'
              },
              {
                kind: 'add_state_definition',
                surfaceRef: 'hub',
                path: 'hub.armed',
                type: 'boolean',
                defaultValue: false,
                description: 'Whether the hub listens.'
              },
              {
                kind: 'add_action',
                ref: 'reading',
                surfaceRef: 'hub',
                name: 'Record reading',
                intent: 'Store a reading pushed by a sensor.',
                actor: 'system'
              },
              {
                kind: 'add_action',
                ref: 'arm',
                surfaceRef: 'hub',
                name: 'Arm the hub',
                intent: 'A person arms the hub.'
              }
            ]
          }
        })
      ) as Ack;
      return { featureId: created.id, refs: built.refs! };
    };

    const actorOf = async (
      repo: InMemoryFeatureRepository,
      featureId: string,
      actionId: string
    ): Promise<unknown> => {
      const feature = await repo.get(featureId as never);
      const action = feature?.surfaces.flatMap((s) => s.actions).find((a) => a.id === actionId);
      return (action as { actor?: unknown } | undefined)?.actor;
    };

    it('round-trips actor through the batch and the granular tools, and null clears it', async () => {
      const { client, server, repo } = await setup();
      const { featureId, refs } = await sensorFeature(client);
      expect(await actorOf(repo, featureId, refs.reading!)).toBe('system');
      // Absent stays absent in storage: the default is derived, never written.
      expect(await actorOf(repo, featureId, refs.arm!)).toBeUndefined();

      const added = parseTextContent(
        await client.callTool({
          name: 'add_action',
          arguments: {
            featureId,
            surfaceId: refs.hub,
            name: 'Nightly purge',
            intent: 'Drop readings older than a month.',
            actor: 'schedule'
          }
        })
      ) as Ack;
      expect(await actorOf(repo, featureId, added.id!)).toBe('schedule');

      await client.callTool({
        name: 'update_action',
        arguments: { featureId, surfaceId: refs.hub, actionId: refs.arm, actor: 'event' }
      });
      expect(await actorOf(repo, featureId, refs.arm!)).toBe('event');

      const cleared = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            operations: [
              { kind: 'update_action', surfaceId: refs.hub, actionId: refs.arm, actor: null }
            ]
          }
        })
      ) as Ack;
      expect(cleared.ok).toBe(true);
      expect(await actorOf(repo, featureId, refs.arm!)).toBeUndefined();
      await server.close();
    });

    it('refuses an actor outside the vocabulary, in a batch as in a granular call', async () => {
      const { client, server } = await setup();
      const { featureId, refs } = await sensorFeature(client);
      const batch = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            operations: [
              { kind: 'update_action', surfaceId: refs.hub, actionId: refs.arm, actor: 'robot' }
            ]
          }
        })
      ) as { ok: boolean; validation: { errors: readonly string[] } };
      expect(batch.ok).toBe(false);
      expect(batch.validation.errors.join()).toContain('unknown actor "robot"');

      const granular = (await client.callTool({
        name: 'update_action',
        arguments: { featureId, surfaceId: refs.hub, actionId: refs.arm, actor: 'robot' }
      })) as { isError?: boolean };
      expect(granular.isError).toBe(true);
      await server.close();
    });

    it('shows the effective actor on every read of an action', async () => {
      const { client, server } = await setup();
      const { featureId, refs } = await sensorFeature(client);

      const index = parseTextContent(
        await client.callTool({ name: 'get_feature', arguments: { featureId } })
      ) as { surfaces: readonly { actions: readonly { id: string; actor: string }[] }[] };
      const indexed = Object.fromEntries(
        index.surfaces.flatMap((s) => s.actions).map((a) => [a.id, a.actor])
      );
      expect(indexed[refs.reading!]).toBe('system');
      expect(indexed[refs.arm!]).toBe('user');

      const listed = parseTextContent(
        await client.callTool({ name: 'list_actions', arguments: { featureId } })
      ) as readonly { actionId: string; actor: string }[];
      expect(listed.find((a) => a.actionId === refs.reading)?.actor).toBe('system');
      expect(listed.find((a) => a.actionId === refs.arm)?.actor).toBe('user');

      const focused = parseTextContent(
        await client.callTool({
          name: 'get_action',
          arguments: { featureId, actionId: refs.arm }
        })
      ) as { actor: string; action: { actor?: string } };
      // The derived value sits beside the stored action, which says nothing.
      expect(focused.actor).toBe('user');
      expect(focused.action.actor).toBeUndefined();
      await server.close();
    });

    it('accepts no_feedback with onBlocked:true and refuses it as a success effect', async () => {
      const { client, server, repo } = await setup();
      const { featureId, refs } = await sensorFeature(client);
      const effect = {
        type: 'no_feedback',
        reason: 'The arm button is inert until pairing completes.',
        description: 'A blocked attempt to arm shows nothing, on purpose.'
      };

      const refused = (await client.callTool({
        name: 'add_effect',
        arguments: { featureId, surfaceId: refs.hub, actionId: refs.arm, effect }
      })) as { isError?: boolean; content: readonly { text: string }[] };
      expect(refused.isError).toBe(true);
      expect(refused.content[0]?.text).toContain("only valid among an action's onBlocked effects");

      const accepted = parseTextContent(
        await client.callTool({
          name: 'add_effect',
          arguments: { featureId, surfaceId: refs.hub, actionId: refs.arm, effect, onBlocked: true }
        })
      ) as Ack;
      expect(accepted.ok).toBe(true);

      const viaBatch = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            operations: [
              {
                kind: 'add_effect',
                surfaceId: refs.hub,
                actionId: refs.reading,
                onBlocked: true,
                effect
              }
            ]
          }
        })
      ) as Ack;
      expect(viaBatch.ok).toBe(true);

      const feature = await repo.get(featureId as never);
      const actions = feature!.surfaces.flatMap((s) => s.actions);
      for (const id of [refs.arm, refs.reading]) {
        const action = actions.find((a) => a.id === id)!;
        expect(action.effects).toHaveLength(0);
        expect(action.onBlockedEffects?.map((e) => e.type)).toEqual(['no_feedback']);
      }
      await server.close();
    });
  });

  describe('acceptance criteria: standing, relations, index key', () => {
    type Ack = { ok: boolean; id?: string; refs?: Record<string, string>; warnings?: readonly string[] };
    type Criterion = {
      id: string;
      title: string;
      status?: string;
      relations?: readonly { kind: string; criterionId: string; featureId?: string; note?: string }[];
    };

    const footsteps = async (client: Client) => {
      const project = parseTextContent(
        await client.callTool({
          name: 'create_project',
          arguments: {
            name: 'Island',
            description: 'A walk on an island.',
            features: [{ name: 'Footsteps', description: 'What a step sounds like.' }]
          }
        })
      ) as { id: string; features: readonly { id: string }[] };
      const featureId = project.features[0]!.id;
      const built = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            operations: [
              {
                kind: 'add_surface',
                ref: 'shore',
                name: 'Shore',
                type: 'custom',
                description: 'Where the player walks.'
              },
              {
                kind: 'add_action',
                ref: 'step',
                surfaceRef: 'shore',
                name: 'Take a step',
                intent: 'The player takes one step.'
              },
              {
                kind: 'add_acceptance_criterion',
                ref: 'silent',
                title: 'Footsteps are silent in water'
              }
            ]
          }
        })
      ) as Ack;
      expect(built.ok).toBe(true);
      return { projectId: project.id, featureId, refs: built.refs! };
    };

    const criteriaOf = async (
      repo: InMemoryFeatureRepository,
      featureId: string
    ): Promise<Record<string, Criterion>> => {
      const feature = await repo.get(featureId as never);
      return Object.fromEntries(
        ((feature?.acceptanceCriteria ?? []) as unknown as Criterion[]).map((c) => [c.id, c])
      );
    };

    it('round-trips status and relations through the batch and the granular tools', async () => {
      const { client, server, repo } = await setup();
      const { featureId, refs } = await footsteps(client);

      // One batch adds the successor (pointing at the old one) and a second
      // successor that points at the first by ref, then marks the old one.
      const batch = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            operations: [
              {
                kind: 'add_acceptance_criterion',
                ref: 'shallow',
                title: 'Shallow water is audible',
                relations: [
                  { kind: 'supersedes', criterionId: refs.silent, note: 'Since the reef level.' }
                ]
              },
              {
                kind: 'add_acceptance_criterion',
                ref: 'wading',
                title: 'Wading is louder than walking',
                status: 'draft',
                relations: [{ kind: 'refines', criterionRef: 'shallow' }]
              },
              { kind: 'update_acceptance_criterion', criterionId: refs.silent, status: 'superseded' }
            ]
          }
        })
      ) as Ack;
      expect(batch.ok).toBe(true);
      // The old criterion is marked in the same batch: nothing to warn about.
      expect(batch.warnings).toBeUndefined();

      let stored = await criteriaOf(repo, featureId);
      expect(stored[refs.silent!]!.status).toBe('superseded');
      expect(stored[batch.refs!.shallow!]!.relations).toEqual([
        { kind: 'supersedes', criterionId: refs.silent, note: 'Since the reef level.' }
      ]);
      expect(stored[batch.refs!.wading!]).toMatchObject({
        status: 'draft',
        relations: [{ kind: 'refines', criterionId: batch.refs!.shallow }]
      });

      // Granular update: `relations: []` clears them, `status: null` clears it.
      const cleared = parseTextContent(
        await client.callTool({
          name: 'update_acceptance_criterion',
          arguments: {
            featureId,
            criterionId: batch.refs!.wading,
            patch: { relations: [], status: null }
          }
        })
      ) as Ack;
      expect(cleared.ok).toBe(true);
      stored = await criteriaOf(repo, featureId);
      // Cleared, and gone from the snapshot once it is serialized.
      expect(stored[batch.refs!.wading!]!.relations).toBeUndefined();
      expect(JSON.stringify(stored[batch.refs!.wading!])).not.toContain('relations');
      expect(stored[batch.refs!.wading!]!.status).toBeUndefined();
      await server.close();
    });

    it('refuses an unknown target, a self relation and a duplicate, and allows another feature', async () => {
      const { client, server } = await setup();
      const { featureId, refs } = await footsteps(client);
      const tryRelations = async (relations: readonly Record<string, unknown>[]) =>
        parseTextContent(
          await client.callTool({
            name: 'apply_batch',
            arguments: {
              featureId,
              dryRun: true,
              operations: [
                { kind: 'update_acceptance_criterion', criterionId: refs.silent, relations }
              ]
            }
          })
        ) as { ok: boolean; validation: { errors?: readonly string[] } };

      const unknown = await tryRelations([{ kind: 'supersedes', criterionId: 'nope' }]);
      expect(unknown.ok).toBe(false);
      expect(unknown.validation.errors!.join()).toContain('does not resolve');

      const self = await tryRelations([{ kind: 'refines', criterionId: refs.silent }]);
      expect(self.validation.errors!.join()).toContain('cannot be related to itself');

      const elsewhere = await tryRelations([
        { kind: 'supersedes', criterionId: 'nope', featureId: 'another-feature' }
      ]);
      expect(elsewhere.ok).toBe(true);

      const granular = (await client.callTool({
        name: 'add_acceptance_criterion',
        arguments: {
          featureId,
          criterion: {
            title: 'Twice the same',
            relations: [
              { kind: 'supersedes', criterionId: refs.silent },
              { kind: 'supersedes', criterionId: refs.silent }
            ]
          }
        }
      })) as { isError?: boolean; content: readonly { text: string }[] };
      expect(granular.isError).toBe(true);
      expect(granular.content[0]?.text).toContain('duplicate relation');
      await server.close();
    });

    it('warns when a criterion is superseded while still active, and never sets the status', async () => {
      const { client, server, repo } = await setup();
      const { featureId, refs } = await footsteps(client);

      const added = parseTextContent(
        await client.callTool({
          name: 'add_acceptance_criterion',
          arguments: {
            featureId,
            criterion: {
              title: 'Shallow water is audible',
              relations: [{ kind: 'supersedes', criterionId: refs.silent }]
            }
          }
        })
      ) as Ack;
      expect(added.ok).toBe(true);
      expect(added.warnings).toHaveLength(1);
      expect(added.warnings![0]).toContain(refs.silent);
      expect(added.warnings![0]).toContain('still active');
      // Authors decide: the old criterion was not touched.
      expect((await criteriaOf(repo, featureId))[refs.silent!]!.status).toBeUndefined();

      // The same advisory from a batch that writes criteria, and from get_spec_gaps.
      const batch = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            dryRun: true,
            operations: [
              { kind: 'update_acceptance_criterion', criterionId: added.id, given: 'ankle deep water' }
            ]
          }
        })
      ) as Ack;
      expect(batch.warnings).toHaveLength(1);

      const gaps = parseTextContent(
        await client.callTool({ name: 'get_spec_gaps', arguments: { featureId } })
      ) as { gaps: readonly { severity: string; entityType: string; entityId: string }[] };
      expect(gaps.gaps).toContainEqual(
        expect.objectContaining({
          severity: 'recommended',
          entityType: 'criterion',
          entityId: refs.silent
        })
      );

      // The index reads it as contested until the author marks it.
      const index = parseTextContent(
        await client.callTool({ name: 'get_feature', arguments: { featureId } })
      ) as {
        acceptanceCriteria: readonly {
          id: string;
          status: string;
          supersededBy: readonly string[];
          standing: string;
        }[];
      };
      expect(index.acceptanceCriteria.find((c) => c.id === refs.silent)).toEqual({
        id: refs.silent,
        title: 'Footsteps are silent in water',
        status: 'active',
        supersededBy: [added.id],
        standing: `active, but superseded by ${added.id}`
      });

      const marked = parseTextContent(
        await client.callTool({
          name: 'update_acceptance_criterion',
          arguments: { featureId, criterionId: refs.silent, patch: { status: 'superseded' } }
        })
      ) as Ack;
      expect(marked.warnings).toBeUndefined();
      const after = parseTextContent(
        await client.callTool({ name: 'get_feature', arguments: { featureId } })
      ) as { acceptanceCriteria: readonly { id: string; standing: string }[] };
      expect(after.acceptanceCriteria.find((c) => c.id === refs.silent)?.standing).toBe(
        `superseded by ${added.id}`
      );
      await server.close();
    });

    it('a batch that writes no criterion carries no standing warning', async () => {
      const { client, server } = await setup();
      const { featureId, refs } = await footsteps(client);
      await client.callTool({
        name: 'add_acceptance_criterion',
        arguments: {
          featureId,
          criterion: {
            title: 'Shallow water is audible',
            relations: [{ kind: 'supersedes', criterionId: refs.silent }]
          }
        }
      });
      const unrelated = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            dryRun: true,
            operations: [
              {
                kind: 'update_action',
                surfaceId: refs.shore,
                actionId: refs.step,
                intent: 'The player takes one step forward.'
              }
            ]
          }
        })
      ) as Ack;
      expect(unrelated.ok).toBe(true);
      expect(unrelated.warnings).toBeUndefined();
      await server.close();
    });

    it('sync_from_index answers a criteria block, and criterion entries move neither synced nor skipped', async () => {
      const { client, server } = await setup();
      const { projectId, featureId, refs } = await footsteps(client);
      const added = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            operations: [
              { kind: 'add_acceptance_criterion', ref: 'shallow', title: 'Shallow water is audible' },
              { kind: 'add_acceptance_criterion', ref: 'wading', title: 'Wading is louder' },
              { kind: 'add_acceptance_criterion', ref: 'mud', title: 'Mud muffles every step' }
            ]
          }
        })
      ) as Ack;
      const code = {
        [`surface:${refs.shore}`]: { status: 'implemented', file: 'shore.ts', line: 1, signature: 'export const shore' },
        [`action:${refs.step}`]: { status: 'implemented', file: 'step.ts', line: 1, signature: 'export const step' }
      };
      const at = '2026-09-20T10:00:00.000Z';
      const evidence = {
        [`criterion:${refs.silent}`]: {
          file: 'silent.test.ts',
          verification: { kind: 'unit', command: 'npx vitest run silent.test.ts', lastResult: { passed: true, at } }
        },
        [`criterion:${added.refs!.shallow}`]: {
          file: 'shallow.test.ts',
          verification: { kind: 'e2e', lastResult: { passed: false, at, summary: '2 of 6 clips too quiet' } }
        },
        [`criterion:${added.refs!.wading}`]: { verification: { kind: 'manual' } }
      };
      type SyncAnswer = {
        ok: boolean;
        synced: number;
        skipped: number;
        orphans: { total: number };
        criteria: {
          total: number;
          indexed: number;
          verified: number;
          failing: number;
          unverified: number;
          entries: readonly { criterionId: string; indexed: boolean; standing: string; file?: string }[];
          malformed: readonly { key: string }[];
        };
      };
      const sync = async (index: Record<string, unknown>) =>
        parseTextContent(
          await client.callTool({ name: 'sync_from_index', arguments: { index, projectId } })
        ) as SyncAnswer;

      const codeOnly = await sync(code);
      const withEvidence = await sync({ ...code, ...evidence });

      expect(withEvidence.criteria).toMatchObject({
        total: 4,
        indexed: 3,
        verified: 1,
        failing: 1,
        unverified: 1,
        malformed: []
      });
      expect(withEvidence.criteria.entries.find((e) => e.criterionId === added.refs!.mud)).toMatchObject({
        indexed: false,
        standing: 'active'
      });
      expect(withEvidence.criteria.entries.find((e) => e.criterionId === refs.silent)?.file).toBe(
        'silent.test.ts'
      );
      // Criterion entries are neither orphans nor implementation reports.
      expect(withEvidence.orphans.total).toBe(0);
      expect(withEvidence.synced).toBe(codeOnly.synced);
      expect(withEvidence.skipped).toBe(codeOnly.skipped);
      expect(withEvidence.ok).toBe(codeOnly.ok);
      expect(codeOnly.criteria).toMatchObject({ total: 4, indexed: 0, verified: 0, failing: 0, unverified: 0 });

      // A malformed block is reported and the sync still answers.
      const broken = await sync({
        ...code,
        [`criterion:${refs.silent}`]: { verification: { kind: 'vibes' } }
      });
      expect(broken.criteria.malformed.map((m) => m.key)).toEqual([`criterion:${refs.silent}`]);
      expect(broken.criteria.unverified).toBe(1);
      expect(broken.synced).toBe(codeOnly.synced);
      await server.close();
    });

    describe('evidence kept with the status', () => {
      type EvidenceRow = {
        criterionId: string;
        title: string;
        standing: string;
        key: string;
        indexed: boolean;
        state: string;
        stale: boolean;
        file?: string;
        line?: number;
        verification?: { kind: string; lastResult?: { passed: boolean } };
        specVersion?: string;
        syncedAt?: string;
      };
      type StatusAnswer = {
        status?: null;
        revision?: number;
        actions?: readonly { actionId: string; auditMeta?: { verifiedAt?: string; kind?: string } }[];
        criteria: readonly EvidenceRow[];
        orphanedCriteria: number;
        verified: { actions: number; total: number };
      };
      type SyncAnswer = {
        ok: boolean;
        criteria: { indexed: number };
        verified: { actions: number; cleared: number };
        criteriaNotKept?: unknown;
      };
      const at = '2026-09-20T10:00:00.000Z';
      // The fixed test clock stamps every element at 2026-05-09.
      const writtenBeforeTheCriterion = '2026-01-01T00:00:00.000Z';
      const writtenAfterTheCriterion = '2026-06-01T00:00:00.000Z';

      const tools = (client: Client, projectId: string, featureId: string) => ({
        sync: async (index: Record<string, unknown>) =>
          parseTextContent(
            await client.callTool({ name: 'sync_from_index', arguments: { index, projectId } })
          ) as SyncAnswer,
        read: async (scope: Record<string, string> = {}) =>
          parseTextContent(
            await client.callTool({
              name: 'get_implementation_status',
              arguments: { featureId, ...scope }
            })
          ) as StatusAnswer
      });

      it('lists every criterion before anything was reported, next to the null status', async () => {
        const { client, server } = await setup();
        const { projectId, featureId, refs } = await footsteps(client);
        const { read } = tools(client, projectId, featureId);

        const answer = await read();

        expect(answer.status).toBeNull();
        expect(answer.criteria).toEqual([
          {
            criterionId: refs.silent,
            title: 'Footsteps are silent in water',
            standing: 'active',
            key: `criterion:${refs.silent}`,
            indexed: false,
            state: 'none',
            stale: false
          }
        ]);
        expect(answer.orphanedCriteria).toBe(0);
        expect(answer.verified).toEqual({ actions: 0, total: 0 });
        // The scoped reads keep their answer as it was.
        expect(await read({ actionId: refs.step! })).toEqual({ status: null });
        await server.close();
      });

      it('keeps what verifies each criterion, and reads it back against the spec', async () => {
        const { client, server } = await setup();
        const { projectId, featureId, refs } = await footsteps(client);
        const { sync, read } = tools(client, projectId, featureId);
        const added = parseTextContent(
          await client.callTool({
            name: 'apply_batch',
            arguments: {
              featureId,
              operations: [
                { kind: 'add_acceptance_criterion', ref: 'shallow', title: 'Shallow water is audible' },
                { kind: 'add_acceptance_criterion', ref: 'wading', title: 'Wading is louder' },
                { kind: 'add_acceptance_criterion', ref: 'mud', title: 'Mud muffles every step' }
              ]
            }
          })
        ) as Ack;
        const code = {
          [`surface:${refs.shore}`]: { status: 'implemented', file: 'shore.ts', line: 1, signature: 'export const shore' },
          [`action:${refs.step}`]: { status: 'implemented', file: 'step.ts', line: 1, signature: 'export const step' }
        };

        const first = await sync({
          ...code,
          [`criterion:${refs.silent}`]: {
            file: 'silent.test.ts',
            line: 12,
            specVersion: writtenBeforeTheCriterion,
            verification: { kind: 'unit', lastResult: { passed: true, at } }
          },
          [`criterion:${added.refs!.shallow}`]: {
            file: 'shallow.test.ts',
            specVersion: writtenAfterTheCriterion,
            verification: { kind: 'e2e', lastResult: { passed: false, at } }
          },
          [`criterion:${added.refs!.wading}`]: { verification: { kind: 'manual' } }
        });
        expect(first.ok).toBe(true);
        expect(first.criteriaNotKept).toBeUndefined();
        expect(first.criteria.indexed).toBe(3);

        const kept = await read();
        const row = (id: string | undefined) => kept.criteria.find((r) => r.criterionId === id)!;
        expect(kept.criteria.map((r) => r.criterionId)).toEqual([
          refs.silent,
          added.refs!.shallow,
          added.refs!.wading,
          added.refs!.mud
        ]);
        expect(row(refs.silent)).toMatchObject({
          indexed: true,
          state: 'verified',
          stale: true,
          file: 'silent.test.ts',
          line: 12,
          specVersion: writtenBeforeTheCriterion,
          syncedAt: '2026-05-09T00:00:00.000Z'
        });
        expect(row(added.refs!.shallow)).toMatchObject({ state: 'failing', stale: false });
        expect(row(added.refs!.wading)).toMatchObject({ state: 'unverified', stale: false });
        expect(row(added.refs!.mud)).toMatchObject({ indexed: false, state: 'none', stale: false });
        expect(kept.orphanedCriteria).toBe(0);
        // The action and surface reports are where they were.
        expect(kept.actions).toHaveLength(1);

        // A partial index: only `shallow` is named, now passing. `silent` and
        // `wading` are not retracted by silence; `mud` still has nothing.
        await sync({
          ...code,
          [`criterion:${added.refs!.shallow}`]: {
            file: 'shallow.test.ts',
            verification: { kind: 'e2e', lastResult: { passed: true, at } }
          }
        });
        const afterPartial = await read();
        const states = Object.fromEntries(afterPartial.criteria.map((r) => [r.criterionId, r.state]));
        expect(states).toEqual({
          [refs.silent!]: 'verified',
          [added.refs!.shallow!]: 'verified',
          [added.refs!.wading!]: 'unverified',
          [added.refs!.mud!]: 'none'
        });

        // An entry that says `missing` removes the record.
        await sync({ ...code, [`criterion:${refs.silent}`]: { status: 'missing', file: 'silent.test.ts' } });
        expect((await read()).criteria.find((r) => r.criterionId === refs.silent)).toMatchObject({
          indexed: false,
          state: 'none'
        });

        // A record whose criterion is gone is left out of the answer, and counted.
        await client.callTool({
          name: 'remove_acceptance_criterion',
          arguments: { featureId, criterionId: added.refs!.wading }
        });
        const afterRemoval = await read();
        expect(afterRemoval.criteria.map((r) => r.criterionId)).not.toContain(added.refs!.wading);
        expect(afterRemoval.orphanedCriteria).toBe(1);
        await server.close();
      });

      it('an index that names no criterion leaves the status record as a 0.23 sync left it', async () => {
        const { client, server } = await setup();
        const { projectId, featureId, refs } = await footsteps(client);
        const { sync, read } = tools(client, projectId, featureId);

        const answer = await sync({
          [`surface:${refs.shore}`]: { status: 'implemented', file: 'shore.ts', line: 1, signature: 'export const shore' },
          [`action:${refs.step}`]: { status: 'implemented', file: 'step.ts', line: 1, signature: 'export const step' }
        });

        expect(answer.verified).toEqual({ actions: 0, cleared: 0 });
        const kept = await read();
        // One revision per report (the action, the surface), none for criteria.
        expect(kept.revision).toBe(2);
        expect(kept.criteria).toHaveLength(1);
        expect(kept.criteria[0]).toMatchObject({ indexed: false, state: 'none' });
        await server.close();
      });

      it('carries verifiedAt into the action report, and clears it when a later sync drops it', async () => {
        const { client, server } = await setup();
        const { projectId, featureId, refs } = await footsteps(client);
        const { sync, read } = tools(client, projectId, featureId);
        const surface = { status: 'implemented', file: 'shore.ts', line: 1, signature: 'export const shore' };
        const step = { status: 'implemented', file: 'step.ts', line: 1, signature: 'export const step' };
        const index = (action: Record<string, unknown>) => ({
          [`surface:${refs.shore}`]: surface,
          [`action:${refs.step}`]: action
        });

        const proven = await sync(index({ ...step, kind: 'domain-service', verifiedAt: at, verifiedScenarios: 3 }));
        expect(proven.verified).toEqual({ actions: 1, cleared: 0 });
        const whole = await read();
        expect(whole.verified).toEqual({ actions: 1, total: 1 });
        expect(whole.actions![0]!.auditMeta).toMatchObject({ verifiedAt: at, kind: 'domain-service' });
        const scoped = (await read({ actionId: refs.step! })) as unknown as {
          action: { auditMeta?: { verifiedAt?: string } };
          criteria?: unknown;
          verified?: unknown;
        };
        expect(scoped.action.auditMeta?.verifiedAt).toBe(at);
        // The scoped reads gain nothing else.
        expect(scoped.criteria).toBeUndefined();
        expect(scoped.verified).toBeUndefined();

        // The same entry, synced without the stamp: the proof goes, and the sync says so.
        const claimed = await sync(index({ ...step, kind: 'domain-service' }));
        expect(claimed.verified).toEqual({ actions: 0, cleared: 1 });
        const after = await read();
        expect(after.verified).toEqual({ actions: 0, total: 1 });
        expect(after.actions![0]!.auditMeta).toEqual({ kind: 'domain-service' });

        // Nothing left to clear the second time, and a non-string stamp is not proof.
        expect((await sync(index({ ...step, verifiedAt: true }))).verified).toEqual({
          actions: 0,
          cleared: 0
        });
        await server.close();
      });

      it('carries the last result of each scenario into the action report, and drops what it cannot read', async () => {
        const { client, server } = await setup();
        const { projectId, featureId, refs } = await footsteps(client);
        const { sync, read } = tools(client, projectId, featureId);
        const surface = { status: 'implemented', file: 'shore.ts', line: 1, signature: 'export const shore' };
        const step = { status: 'implemented', file: 'step.ts', line: 1, signature: 'export const step' };
        const index = (action: Record<string, unknown>) => ({
          [`surface:${refs.shore}`]: surface,
          [`action:${refs.step}`]: action
        });
        type Meta = { verifiedAt?: string; scenarioResults?: Record<string, unknown> };

        // One scenario failed: no verifiedAt, and the failure is kept apart from what never ran.
        await sync(
          index({
            ...step,
            scenarioResults: {
              s1: { passed: true, at, revision: 'abc1234' },
              s2: { passed: false, at, revision: 'abc1234', dirty: true },
              s3: { passed: 'yes', at },
              s4: { passed: true }
            }
          })
        );
        const whole = await read();
        expect((whole.actions![0]!.auditMeta as Meta).scenarioResults).toEqual({
          s1: { passed: true, at, revision: 'abc1234' },
          s2: { passed: false, at, revision: 'abc1234', dirty: true }
        });
        expect((whole.actions![0]!.auditMeta as Meta).verifiedAt).toBeUndefined();
        const scoped = (await read({ actionId: refs.step! })) as unknown as { action: { auditMeta?: Meta } };
        expect(scoped.action.auditMeta?.scenarioResults?.s2).toEqual({ passed: false, at, revision: 'abc1234', dirty: true });

        // Rebuilt from the entry on every report: synced without them, they go.
        await sync(index({ ...step, kind: 'domain-service' }));
        expect((await read()).actions![0]!.auditMeta).toEqual({ kind: 'domain-service' });
        await server.close();
      });

      it('never moves maturity, whatever the evidence says', async () => {
        const { client, server } = await setup();
        const { projectId, featureId, refs } = await footsteps(client);
        const { sync } = tools(client, projectId, featureId);
        const score = async () =>
          JSON.stringify(
            parseTextContent(await client.callTool({ name: 'score_feature', arguments: { featureId } }))
          );
        const before = await score();

        await sync({
          [`surface:${refs.shore}`]: { status: 'implemented', file: 'shore.ts', line: 1, signature: 'export const shore' },
          [`action:${refs.step}`]: { status: 'implemented', file: 'step.ts', line: 1, signature: 'step', verifiedAt: at },
          [`criterion:${refs.silent}`]: { verification: { kind: 'unit', lastResult: { passed: false, at } } }
        });

        expect(await score()).toBe(before);
        await server.close();
      });
    });

    it('get_drift reports a criterion entry stale after the criterion changed, never an orphan', async () => {
      const { client, server } = await setup();
      const { projectId, featureId, refs } = await footsteps(client);
      const key = `criterion:${refs.silent}`;
      // The fixed test clock stamps every write at 2026-05-09.
      const drift = async (specVersion: string) =>
        parseTextContent(
          await client.callTool({
            name: 'get_drift',
            arguments: { projectId, index: { [key]: { specVersion, verification: { kind: 'unit' } } } }
          })
        ) as { stale: readonly { key: string; scope: string }[]; orphans: readonly unknown[]; checked: number };

      const fresh = await drift('2026-06-01T00:00:00.000Z');
      expect(fresh).toMatchObject({ stale: [], orphans: [], checked: 1 });

      const old = await drift('2026-01-01T00:00:00.000Z');
      expect(old.orphans).toEqual([]);
      expect(old.stale).toEqual([expect.objectContaining({ key, scope: 'element' })]);
      expect(featureId).toBeTruthy();
      await server.close();
    });
  });

  it('stores a shared entity once and resolves it from every referencing feature', async () => {
    const { client, server, repo } = await setup();

    const project = parseTextContent(
      await client.callTool({
        name: 'create_project',
        arguments: {
          name: 'Commerce',
          description: 'Ordering and fulfilment.',
          features: [
            { name: 'Data Model', description: 'Canonical domain objects.' },
            { name: 'Checkout', description: 'Pay for a cart.' },
            { name: 'Fulfilment', description: 'Ship what was paid for.' }
          ]
        }
      })
    ) as { id: string; features: readonly { id: string }[] };
    const [dataModelId, checkoutId, fulfilmentId] = project.features.map((f) => f.id) as [
      string,
      string,
      string
    ];

    // The copy-per-feature pattern this feature exists to kill: the same Order
    // entity authored identically in three features.
    const addOrder = async (featureId: string) =>
      parseTextContent(
        await client.callTool({
          name: 'add_entity',
          arguments: {
            featureId,
            namespace: 'order',
            description: 'A customer order.',
            fields: [
              { name: 'total', type: 'number', description: 'Order total in cents.' }
            ]
          }
        })
      ) as { id: string };
    await addOrder(dataModelId);
    await addOrder(checkoutId);
    await addOrder(fulfilmentId);

    const promoted = parseTextContent(
      await client.callTool({
        name: 'promote_to_project_library',
        arguments: { featureId: dataModelId, kind: 'entity', id: (await addOrderId(repo, dataModelId)) }
      })
    ) as { ok: boolean; id: string; rewrittenFeatures: readonly string[] };
    expect(promoted.ok).toBe(true);
    // All three features were collapsed onto the one canonical definition.
    expect(promoted.rewrittenFeatures.sort()).toEqual(
      [dataModelId, checkoutId, fulfilmentId].sort()
    );

    // Stored ONCE: the project holds the definition, the features hold refs.
    const stored = await repo.get(checkoutId as never);
    expect(stored?.entities).toHaveLength(0);
    expect(stored?.entityRefs).toEqual([promoted.id]);

    // …and every consumer still sees it as if it were local. get_feature runs
    // through the same project-scoped repository verify and model_check do.
    const index = parseTextContent(
      await client.callTool({ name: 'get_feature', arguments: { featureId: fulfilmentId } })
    ) as { entities: readonly { id: string }[] };
    expect(index.entities.map((e) => e.id)).toEqual([promoted.id]);

    const verdict = parseTextContent(
      await client.callTool({ name: 'verify', arguments: { featureId: checkoutId } })
    ) as { passed: boolean; features: readonly { checks: readonly { status: string }[] }[] };
    expect(verdict.features[0]?.checks.every((c) => c.status !== 'fail')).toBe(true);

    await server.close();
  });

  it('reports a dangling library ref per feature instead of losing the feature', async () => {
    const { client, server, repo } = await setup();
    const project = parseTextContent(
      await client.callTool({
        name: 'create_project',
        arguments: {
          name: 'Billing',
          description: 'Invoices.',
          features: [{ name: 'Invoices', description: 'Issue invoices.' }]
        }
      })
    ) as { id: string; features: readonly { id: string }[] };
    const featureId = project.features[0]!.id;

    await client.callTool({
      name: 'add_entity',
      arguments: {
        featureId,
        namespace: 'invoice',
        description: 'A bill.',
        fields: []
      }
    });
    const entityId = await addOrderId(repo, featureId);
    const promoted = parseTextContent(
      await client.callTool({
        name: 'promote_to_project_library',
        arguments: { featureId, kind: 'entity', id: entityId }
      })
    ) as { id: string };

    await client.callTool({
      name: 'remove_project_definition',
      arguments: { projectId: project.id, kind: 'entity', id: promoted.id }
    });

    // The feature still LOADS (never a whole-query failure) and names the fix.
    const stillThere = parseTextContent(
      await client.callTool({ name: 'list_features', arguments: {} })
    ) as readonly unknown[];
    expect(stillThere.length).toBeGreaterThan(0);

    const verdict = parseTextContent(
      await client.callTool({ name: 'get_spec_gaps', arguments: { featureId } })
    ) as unknown;
    expect(verdict).toBeDefined();

    const library = parseTextContent(
      await client.callTool({ name: 'list_project_library', arguments: { projectId: project.id } })
    ) as { dangling: readonly { kind: string; id: string; featureId: string }[] };
    expect(library.dangling).toEqual([
      { kind: 'entity', id: promoted.id, featureId }
    ]);

    await server.close();
  });

  describe('sync_from_index: a surface resolves its children unless it is missing', () => {
    type SurfaceAck = { ok: boolean; scope: string; found: number; missing: number };
    type SyncAnswer = { ok: boolean; orphans: { total: number }; acks: readonly SurfaceAck[] };

    // One surface with two states and one invariant, every one of them indexed.
    // Only the status of the `surface:<id>` entry changes between runs.
    const island = async (client: Client) => {
      const project = parseTextContent(
        await client.callTool({
          name: 'create_project',
          arguments: {
            name: 'Island',
            description: 'A walk on an island.',
            features: [{ name: 'Tide', description: 'What the sea does.' }]
          }
        })
      ) as { id: string; features: readonly { id: string }[] };
      const featureId = project.features[0]!.id;
      const built = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId,
            operations: [
              { kind: 'add_surface', ref: 'shore', name: 'Shore', type: 'custom', description: 'Where the tide reaches.' },
              { kind: 'add_state_definition', surfaceRef: 'shore', path: 'tide.level', type: 'number', defaultValue: 0, description: 'How high the water is.' },
              { kind: 'add_state_definition', surfaceRef: 'shore', path: 'tide.rising', type: 'boolean', defaultValue: false, description: 'Whether it comes in.' },
              {
                kind: 'add_surface_invariant',
                ref: 'floor',
                surfaceRef: 'shore',
                name: 'Level never negative',
                description: 'The water level is never below zero.',
                condition: { left: 'tide.level', operator: 'greater_or_equal', right: 0 },
                message: 'The tide cannot go below zero.'
              }
            ]
          }
        })
      ) as { ok: boolean; refs: Record<string, string> };
      expect(built, JSON.stringify(built)).toMatchObject({ ok: true });
      return { projectId: project.id, refs: built.refs };
    };

    const run = async (client: Client, projectId: string, refs: Record<string, string>, status: string) => {
      const at = (file: string) => ({ status: 'implemented', file, line: 1, signature: `export const ${file}` });
      const answer = parseTextContent(
        await client.callTool({
          name: 'sync_from_index',
          arguments: {
            projectId,
            index: {
              [`surface:${refs.shore}`]: { status, file: 'shore.ts', line: 1, signature: 'export const shore' },
              'state:tide.level': at('level'),
              'state:tide.rising': at('rising'),
              [`surface_invariant:${refs.floor}`]: at('floor')
            }
          }
        })
      ) as SyncAnswer;
      return { answer, surface: answer.acks.find((a) => a.scope === 'surface')! };
    };

    it('a partial surface still reports its indexed states and invariants as found', async () => {
      const { client, server } = await setup();
      const { projectId, refs } = await island(client);

      const implemented = await run(client, projectId, refs, 'implemented');
      const partial = await run(client, projectId, refs, 'partial');

      expect(implemented.surface).toMatchObject({ ok: true, found: 3, missing: 0 });
      // The field report: every state of a partial surface came back missing
      // while the sync said ok with zero orphans.
      expect(partial.surface).toMatchObject({ ok: true, found: 3, missing: 0 });
      expect(partial.answer.orphans.total).toBe(0);
      await server.close();
    });

    it('a missing surface resolves none of its children', async () => {
      const { client, server } = await setup();
      const { projectId, refs } = await island(client);

      const missing = await run(client, projectId, refs, 'missing');

      expect(missing.surface).toMatchObject({ ok: true, found: 0, missing: 3 });
      await server.close();
    });

    it('names the children a sent surface came without, and stays ok (criterion 1f758e2d)', async () => {
      const { client, server } = await setup();
      const { projectId, refs } = await island(client);

      const answer = parseTextContent(
        await client.callTool({
          name: 'sync_from_index',
          arguments: {
            projectId,
            index: {
              [`surface:${refs.shore}`]: { status: 'implemented', file: 'shore.ts', line: 1, signature: 'export const shore' },
              'state:tide.level': { status: 'implemented', file: 'level', line: 1, signature: 'export const level' }
            }
          }
        })
      ) as SyncAnswer & { incomplete: { total: number; entries: { key: string; missing: string[] }[] } };

      expect(answer.ok).toBe(true);
      expect(answer.incomplete.total).toBe(1);
      expect(answer.incomplete.entries[0]).toMatchObject({
        key: `surface:${refs.shore}`,
        missing: ['state:tide.rising', `surface_invariant:${refs.floor}`]
      });
      const complete = await run(client, projectId, refs, 'implemented');
      expect((complete.answer as unknown as { incomplete: { total: number } }).incomplete.total).toBe(0);
      await server.close();
    });
  });

  describe('apply_batch: every minted id and every state rename in the answer', () => {
    type Created = { op: number; kind: string; id: string; path?: string; key?: string };
    type Renamed = { from: string; to: string; stateDefinitionId: string; surfaceId: string; featureId: string };
    type Answer = {
      ok: boolean;
      refs: Record<string, string>;
      created: readonly Created[];
      renamed?: readonly Renamed[];
      commitToken?: string;
    };

    const newFeature = async (client: Client) => {
      const project = parseTextContent(
        await client.callTool({
          name: 'create_project',
          arguments: {
            name: 'Island',
            description: 'A walk on an island.',
            features: [{ name: 'Tide', description: 'What the sea does.' }]
          }
        })
      ) as { id: string; features: readonly { id: string }[] };
      return { projectId: project.id, featureId: project.features[0]!.id };
    };
    const batch = async (client: Client, args: Record<string, unknown>) =>
      parseTextContent(await client.callTool({ name: 'apply_batch', arguments: args })) as Answer;

    // Only the surface and the action carry a ref: the rest is what agents
    // used to re-read the feature for.
    const operations = [
      { kind: 'add_surface', ref: 'shore', name: 'Shore', type: 'custom', description: 'Where the tide reaches.' },
      { kind: 'add_state_definition', surfaceRef: 'shore', path: 'tide.level', type: 'number', defaultValue: 0, description: 'How high the water is.' },
      { kind: 'add_action', ref: 'wait', surfaceRef: 'shore', name: 'Wait', intent: 'Let the tide come in.' },
      {
        kind: 'add_action_rule',
        surfaceRef: 'shore',
        actionRef: 'wait',
        rule: {
          category: 'validation',
          condition: { left: 'tide.level', operator: 'greater_than', right: 9 },
          description: 'No waiting once the shore is flooded.',
          effect: { type: 'block_action', reason: 'The shore is under water.', description: 'Blocks the wait.' }
        }
      },
      {
        kind: 'add_surface_invariant',
        surfaceRef: 'shore',
        name: 'Level never negative',
        description: 'The water level is never below zero.',
        condition: { left: 'tide.level', operator: 'greater_or_equal', right: 0 },
        message: 'The tide cannot go below zero.'
      },
      { kind: 'add_event', name: 'tide.turned', description: 'The tide changed direction.' },
      { kind: 'add_acceptance_criterion', title: 'The tide never floods the path' }
    ];

    it('lists what every add op created, ref or not, the same way in the dry run and the commit', async () => {
      const { client, server, repo } = await setup();
      const { featureId } = await newFeature(client);

      const dry = await batch(client, { featureId, dryRun: true, operations });
      expect(dry.ok).toBe(true);
      const committed = await batch(client, { commit: dry.commitToken });
      expect(committed.ok).toBe(true);

      // Refs are unchanged: only the ops that carried one.
      expect(Object.keys(committed.refs).sort()).toEqual(['shore', 'wait']);
      expect(committed.created).toEqual(dry.created);
      expect(committed.renamed).toBeUndefined();

      const feature = (await repo.get(featureId as never))!;
      const surface = feature.surfaces[0]!;
      const action = surface.actions[0]!;
      expect(committed.created).toEqual([
        { op: 0, kind: 'surface', id: String(surface.id), key: `surface:${surface.id}` },
        {
          op: 1,
          kind: 'state_definition',
          id: String(surface.stateDefinitions[0]!.id),
          path: 'tide.level',
          key: 'state:tide.level'
        },
        { op: 2, kind: 'action', id: String(action.id), key: `action:${action.id}` },
        { op: 3, kind: 'action_rule', id: String(action.rules[0]!.id), key: `rule:${action.rules[0]!.id}` },
        {
          op: 4,
          kind: 'surface_invariant',
          id: String(surface.invariants[0]!.id),
          key: `surface_invariant:${surface.invariants[0]!.id}`
        },
        { op: 5, kind: 'event', id: String(feature.events![0]!.id), key: 'event:tide.turned' },
        {
          op: 6,
          kind: 'acceptance_criterion',
          id: String(feature.acceptanceCriteria![0]!.id),
          key: `criterion:${feature.acceptanceCriteria![0]!.id}`
        }
      ]);
      await server.close();
    });

    it('a direct apply and a refused batch carry it too', async () => {
      const { client, server } = await setup();
      const { featureId } = await newFeature(client);

      const direct = await batch(client, { featureId, operations: operations.slice(0, 2) });
      expect(direct.ok).toBe(true);
      expect(direct.created.map((c) => c.kind)).toEqual(['surface', 'state_definition']);

      // A second state on the same path is refused: the answer still says what
      // would have been minted, as `refs` always did.
      const refused = await batch(client, {
        featureId,
        operations: [
          { kind: 'add_state_definition', surfaceId: direct.refs.shore, path: 'tide.level', type: 'number', defaultValue: 0, description: 'Twice.' }
        ]
      });
      expect(refused.ok).toBe(false);
      expect(refused.created).toHaveLength(1);
      expect(refused.created[0]).toMatchObject({ op: 0, kind: 'state_definition', path: 'tide.level' });
      await server.close();
    });

    it('reports a state rename as index keys, and sync_from_index names where the old key went', async () => {
      const { client, server } = await setup();
      const { projectId, featureId } = await newFeature(client);
      const built = await batch(client, { featureId, operations: operations.slice(0, 3) });
      const stateId = built.created.find((c) => c.kind === 'state_definition')!.id;
      const shore = built.refs.shore!;

      const renamed = await batch(client, {
        featureId,
        operations: [
          { kind: 'update_state_definition', surfaceId: shore, stateDefinitionId: stateId, path: 'tide.depth' },
          { kind: 'update_state_definition', surfaceId: shore, stateDefinitionId: stateId, path: 'tide.height' }
        ]
      });
      expect(renamed.ok).toBe(true);
      expect(renamed.created).toEqual([]);
      // Two renames in one batch are one move, from where the index last saw it.
      expect(renamed.renamed).toEqual([
        { from: 'state:tide.level', to: 'state:tide.height', stateDefinitionId: stateId, surfaceId: shore, featureId }
      ]);

      type Orphan = { key: string; hint: string; renamedTo?: readonly string[] };
      const sync = parseTextContent(
        await client.callTool({
          name: 'sync_from_index',
          arguments: {
            projectId,
            index: {
              [`surface:${shore}`]: { status: 'implemented', file: 'shore.ts', line: 1, signature: 'export const shore' },
              'state:tide.level': { status: 'implemented', file: 'tide.ts', line: 1, signature: 'export const level' },
              'state:tide.depth': { status: 'implemented', file: 'tide.ts', line: 2, signature: 'export const depth' }
            }
          }
        })
      ) as { orphans: { entries: readonly Orphan[] } };
      const byKey = Object.fromEntries(sync.orphans.entries.map((o) => [o.key, o]));
      expect(byKey['state:tide.level']?.renamedTo).toEqual(['state:tide.height']);
      expect(byKey['state:tide.level']?.hint).toMatch(/renamed to `state:tide\.height`/);
      expect(byKey['state:tide.depth']?.renamedTo).toEqual(['state:tide.height']);
      await server.close();
    });

    it('says nothing about a rename the same batch undid', async () => {
      const { client, server } = await setup();
      const { featureId } = await newFeature(client);
      const built = await batch(client, { featureId, operations: operations.slice(0, 3) });
      const stateId = built.created.find((c) => c.kind === 'state_definition')!.id;
      const shore = built.refs.shore!;

      const undone = await batch(client, {
        featureId,
        dryRun: true,
        operations: [
          { kind: 'update_state_definition', surfaceId: shore, stateDefinitionId: stateId, path: 'tide.depth' },
          { kind: 'update_state_definition', surfaceId: shore, stateDefinitionId: stateId, path: 'tide.level' }
        ]
      });
      expect(undone.ok).toBe(true);
      expect(undone.renamed).toBeUndefined();

      await server.close();
    });
  });

  describe('action exposures', () => {
    type Batch = {
      ok: boolean;
      refs?: Record<string, string>;
      created?: readonly { kind: string; id: string; key?: string }[];
      validation?: { errors: readonly string[] };
    };
    type StoredExposure = {
      id: string;
      channel: string;
      operation?: string;
      withheld?: { reason: string };
    };

    const batch = async (client: Client, featureId: string, operations: unknown[]) =>
      parseTextContent(
        await client.callTool({ name: 'apply_batch', arguments: { featureId, operations } })
      ) as Batch;

    // Update issue is offered on every channel; Delete issue is kept off MCP on
    // purpose. The example the change was asked with.
    const issueFeature = async (client: Client) => {
      const created = parseTextContent(
        await client.callTool({
          name: 'create_feature',
          arguments: { name: 'Issues', description: 'Track issues.' }
        })
      ) as { id: string };
      const built = await batch(client, created.id, [
        {
          kind: 'add_surface',
          ref: 'board',
          name: 'Board',
          type: 'screen',
          description: 'Issues.'
        },
        {
          kind: 'add_action',
          ref: 'update',
          surfaceRef: 'board',
          name: 'Update issue',
          intent: 'Edit an issue.'
        },
        {
          kind: 'add_action',
          ref: 'delete',
          surfaceRef: 'board',
          name: 'Delete issue',
          intent: 'Drop an issue.'
        },
        {
          kind: 'add_action_exposure',
          ref: 'upUi',
          surfaceRef: 'board',
          actionRef: 'update',
          channel: 'ui'
        },
        {
          kind: 'add_action_exposure',
          ref: 'upApi',
          surfaceRef: 'board',
          actionRef: 'update',
          channel: 'api',
          operation: 'PUT /issues/:id'
        },
        {
          kind: 'add_action_exposure',
          ref: 'upMcp',
          surfaceRef: 'board',
          actionRef: 'update',
          channel: 'mcp',
          operation: 'update_issue'
        },
        {
          kind: 'add_action_exposure',
          ref: 'delApi',
          surfaceRef: 'board',
          actionRef: 'delete',
          channel: 'api',
          operation: 'DELETE /issues/:id'
        },
        {
          kind: 'add_action_exposure',
          ref: 'delMcp',
          surfaceRef: 'board',
          actionRef: 'delete',
          channel: 'mcp',
          withheld: { reason: 'Deleting is never left to an agent.' }
        }
      ]);
      expect(built.validation?.errors ?? []).toEqual([]);
      expect(built.ok).toBe(true);
      return { featureId: created.id, refs: built.refs!, created: built.created ?? [] };
    };

    const exposuresOf = async (
      repo: InMemoryFeatureRepository,
      featureId: string,
      actionId: string
    ): Promise<readonly StoredExposure[] | undefined> => {
      const feature = await repo.get(featureId as never);
      const action = feature?.surfaces.flatMap((s) => s.actions).find((a) => a.id === actionId);
      return (action as { exposures?: readonly StoredExposure[] } | undefined)?.exposures;
    };

    it('authors exposures in the same batch as their action and names their index keys', async () => {
      const { client, server, repo } = await setup();
      const { featureId, refs, created } = await issueFeature(client);

      const update = await exposuresOf(repo, featureId, refs.update!);
      expect(update?.map((e) => [e.channel, e.operation])).toEqual([
        ['ui', undefined],
        ['api', 'PUT /issues/:id'],
        ['mcp', 'update_issue']
      ]);
      const del = await exposuresOf(repo, featureId, refs.delete!);
      expect(del?.find((e) => e.channel === 'mcp')).toEqual({
        id: refs.delMcp,
        channel: 'mcp',
        withheld: { reason: 'Deleting is never left to an agent.' }
      });

      const minted = created.filter((c) => c.kind === 'action_exposure');
      expect(minted).toHaveLength(5);
      expect(minted.find((c) => c.id === refs.upApi)?.key).toBe(`exposure:${refs.upApi}`);
      await server.close();
    });

    it('shows the declared channels on the cheap reads and says nothing for an action without any', async () => {
      const { client, server } = await setup();
      const { featureId, refs } = await issueFeature(client);
      await batch(client, featureId, [
        {
          kind: 'add_action',
          ref: 'bare',
          surfaceId: refs.board,
          name: 'Archive issue',
          intent: 'Hide it.'
        }
      ]);

      const listed = parseTextContent(
        await client.callTool({ name: 'list_actions', arguments: { featureId } })
      ) as readonly { actionName: string; exposures?: { offered: string[]; withheld: string[] } }[];
      const by = Object.fromEntries(listed.map((a) => [a.actionName, a.exposures]));
      expect(by['Update issue']).toEqual({ offered: ['ui', 'api', 'mcp'], withheld: [] });
      expect(by['Delete issue']).toEqual({ offered: ['api'], withheld: ['mcp'] });
      // Undeclared is not a statement: no empty block, no "missing" marker.
      expect(by['Archive issue']).toBeUndefined();

      const index = parseTextContent(
        await client.callTool({ name: 'get_feature', arguments: { featureId } })
      ) as { surfaces: readonly { actions: readonly { name: string; exposures?: unknown }[] }[] };
      const indexed = index.surfaces.flatMap((s) => s.actions);
      expect(indexed.find((a) => a.name === 'Delete issue')?.exposures).toEqual({
        offered: ['api'],
        withheld: ['mcp']
      });
      await server.close();
    });

    it('refuses what an exposure cannot say, with the sentence that explains it', async () => {
      const { client, server } = await setup();
      const { featureId, refs } = await issueFeature(client);
      const refused = async (op: Record<string, unknown>, needle: string) => {
        const r = await batch(client, featureId, [
          { surfaceId: refs.board, actionId: refs.delete, ...op }
        ]);
        expect(r.ok).toBe(false);
        expect(r.validation?.errors.join('\n')).toContain(needle);
      };
      await refused(
        { kind: 'add_action_exposure', channel: 'webhook' },
        'unknown channel "webhook"'
      );
      await refused(
        { kind: 'add_action_exposure', channel: 'cli', withheld: {} },
        'a withheld exposure needs withheld.reason'
      );
      await refused(
        {
          kind: 'add_action_exposure',
          channel: 'cli',
          operation: 'issue rm',
          withheld: { reason: 'No.' }
        },
        'a withheld exposure takes no operation'
      );
      await refused(
        { kind: 'add_action_exposure', channel: 'mcp', operation: 'delete_issue' },
        'exposed on mcp and withheld from mcp at once'
      );
      // One address runs one behavior, spacing aside.
      await refused(
        { kind: 'add_action_exposure', channel: 'api', operation: 'PUT  /issues/:id' },
        `is already exposed by action ${refs.update}`
      );
      await server.close();
    });

    it('updates, clears and removes an exposure, and drops them with their action', async () => {
      const { client, server, repo } = await setup();
      const { featureId, refs } = await issueFeature(client);

      const offered = await batch(client, featureId, [
        {
          kind: 'update_action_exposure',
          surfaceId: refs.board,
          actionId: refs.delete,
          exposureId: refs.delMcp,
          withheld: null,
          operation: 'delete_issue'
        }
      ]);
      expect(offered.ok).toBe(true);
      expect(
        (await exposuresOf(repo, featureId, refs.delete!))?.find((e) => e.id === refs.delMcp)
      ).toEqual({
        id: refs.delMcp,
        channel: 'mcp',
        operation: 'delete_issue'
      });

      // An update that names nothing is refused, never acked as a silent no-op.
      const empty = (await client.callTool({
        name: 'apply_batch',
        arguments: {
          featureId,
          operations: [
            {
              kind: 'update_action_exposure',
              surfaceId: refs.board,
              actionId: refs.delete,
              exposureId: refs.delMcp
            }
          ]
        }
      })) as { isError?: boolean; content: { text: string }[] };
      expect(empty.isError).toBe(true);
      expect(empty.content[0]!.text).toContain('nothing to update');

      await batch(client, featureId, [
        {
          kind: 'remove_action_exposure',
          surfaceId: refs.board,
          actionId: refs.delete,
          exposureId: refs.delMcp
        },
        {
          kind: 'remove_action_exposure',
          surfaceId: refs.board,
          actionId: refs.delete,
          exposureId: refs.delApi
        }
      ]);
      // The last one removed drops the field: the action reads as before any.
      expect(await exposuresOf(repo, featureId, refs.delete!)).toBeUndefined();

      await batch(client, featureId, [
        { kind: 'remove_action', surfaceId: refs.board, actionId: refs.update }
      ]);
      const feature = await repo.get(featureId as never);
      expect(JSON.stringify(feature)).not.toContain('update_issue');
      await server.close();
    });

    it('lets a rule read the channel a call arrives through, and refuses a call on a withheld channel', async () => {
      const { client, server } = await setup();
      const { featureId, refs } = await issueFeature(client);
      const guarded = await batch(client, featureId, [
        { kind: 'add_action_exposure', surfaceId: refs.board, actionId: refs.delete, channel: 'webmcp', operation: 'delete_issue' },
        {
          kind: 'add_parameter',
          surfaceId: refs.board,
          actionId: refs.delete,
          name: 'confirmed',
          type: 'boolean',
          required: false,
          defaultValue: false,
          description: 'The person confirmed the deletion.'
        },
        {
          kind: 'add_action_rule',
          surfaceId: refs.board,
          actionId: refs.delete,
          rule: {
            category: 'permissions',
            description: 'An agent in the page asks the person first.',
            condition: {
              kind: 'all',
              conditions: [
                { left: { kind: 'param', name: '$channel' }, operator: 'equals', right: 'webmcp' },
                { left: { kind: 'param', name: 'confirmed' }, operator: 'is_false' }
              ]
            },
            effect: { type: 'block_action', reason: 'Ask the person to confirm.', description: 'Refused.' }
          }
        },
        ...[
          ['webmcp, unconfirmed', 'webmcp', false, 'blocked'],
          ['webmcp, confirmed', 'webmcp', true, 'success'],
          ['api', 'api', false, 'success'],
          ['mcp is withheld', 'mcp', true, 'blocked']
        ].map(([name, channel, confirmed, expectedStatus]) => ({
          kind: 'add_scenario',
          surfaceId: refs.board,
          actionId: refs.delete,
          name,
          description: `Delete through ${channel}.`,
          parameterOverrides: [
            { parameterName: '$channel', value: channel },
            { parameterName: 'confirmed', value: confirmed }
          ],
          expectedStatus
        }))
      ]);
      expect(guarded.validation?.errors ?? []).toEqual([]);
      expect(guarded.ok).toBe(true);
      const run = guarded as unknown as { scenarios?: { run: number; failed: readonly unknown[] } };
      expect(run.scenarios?.run).toBe(4);
      expect(run.scenarios?.failed).toEqual([]);
      await server.close();
    });

    it('refuses a channel read that can never hold', async () => {
      const { client, server } = await setup();
      const { featureId, refs } = await issueFeature(client);
      const rule = (right: string) => ({
        category: 'permissions',
        description: 'Channel guard.',
        condition: { left: { kind: 'param', name: '$channel' }, operator: 'equals', right },
        effect: { type: 'block_action', reason: 'No.', description: 'Refused.' }
      });
      // cli is not offered: a call can never arrive through it.
      const unoffered = await batch(client, featureId, [
        { kind: 'add_action_rule', surfaceId: refs.board, actionId: refs.update, rule: rule('cli') }
      ]);
      expect(unoffered.ok).toBe(false);
      expect(unoffered.validation?.errors.join('\n')).toContain('a channel the action is not offered on');

      // An action with no exposure has no caller channel at all.
      const bare = await batch(client, featureId, [
        { kind: 'add_action', ref: 'bare', surfaceId: refs.board, name: 'Archive issue', intent: 'Hide it.' },
        { kind: 'add_action_rule', surfaceId: refs.board, actionRef: 'bare', rule: rule('ui') }
      ]);
      expect(bare.ok).toBe(false);
      expect(bare.validation?.errors.join('\n')).toContain('add_action_exposure');

      // The name is reserved.
      const reserved = await batch(client, featureId, [
        {
          kind: 'add_parameter',
          surfaceId: refs.board,
          actionId: refs.update,
          name: '$channel',
          type: 'string',
          required: false,
          description: 'Clash.'
        }
      ]);
      expect(reserved.ok).toBe(false);
      expect(reserved.validation?.errors.join('\n')).toContain('is reserved');
      await server.close();
    });
  });

  describe('simulate_steps', () => {
    type Walk = {
      ok: boolean;
      persisted?: boolean;
      errors?: readonly string[];
      batch?: { refs: Record<string, string> };
      notRun?: number;
      steps?: readonly {
        actionName: string;
        status: string;
        refusedBecause: readonly string[];
        changes: readonly { path: string; before: unknown; after: unknown }[];
        movedTo: { surfaceName: string } | null;
      }[];
      finalState?: Record<string, unknown>;
    };
    const walk = async (client: Client, args: Record<string, unknown>) =>
      parseTextContent(await client.callTool({ name: 'simulate_steps', arguments: args })) as Walk;

    // A cart built entirely by the call: it exists nowhere, and stays nowhere.
    const cartOps = [
      { kind: 'add_surface', ref: 'cart', name: 'Cart', type: 'screen', description: 'The cart.' },
      { kind: 'add_surface', ref: 'done', name: 'Thanks', type: 'screen', description: 'Order placed.' },
      {
        kind: 'add_state_definition',
        surfaceRef: 'cart',
        path: 'cart.items',
        type: 'number',
        defaultValue: 0,
        description: 'Items in the cart.',
        sharedWith: ['done']
      },
      { kind: 'add_action', ref: 'add', surfaceRef: 'cart', name: 'Add item', intent: 'Put one item in.' },
      {
        kind: 'add_effect',
        surfaceRef: 'cart',
        actionRef: 'add',
        effect: {
          type: 'set_state',
          path: 'cart.items',
          value: { kind: 'add', left: { kind: 'state', path: 'cart.items' }, right: { kind: 'literal', value: 1 } },
          description: 'One more item.'
        }
      },
      { kind: 'add_action', ref: 'checkout', surfaceRef: 'cart', name: 'Check out', intent: 'Place the order.' },
      {
        kind: 'add_action_rule',
        surfaceRef: 'cart',
        actionRef: 'checkout',
        rule: {
          category: 'validation',
          description: 'Nothing to order.',
          condition: { left: 'cart.items', operator: 'equals', right: 0 },
          effect: { type: 'block_action', reason: 'Your cart is empty.', description: 'Refused.' }
        }
      },
      {
        kind: 'add_effect',
        surfaceRef: 'cart',
        actionRef: 'checkout',
        effect: { type: 'transition_surface', targetRef: 'done', description: 'Show the thanks page.' }
      }
    ];

    it('walks a feature that exists only in the call, and saves nothing', async () => {
      const { client, server, repo } = await setup();
      const before = (await repo.list()).length;
      const result = await walk(client, {
        featureId: 'draft-cart',
        blank: true,
        operations: cartOps,
        steps: [{ actionRef: 'checkout' }, { actionRef: 'add' }, { actionRef: 'checkout' }]
      });
      expect(result.errors ?? []).toEqual([]);
      expect(result.ok).toBe(true);
      expect(result.persisted).toBe(false);
      const [refused, added, placed] = result.steps!;
      expect(refused).toMatchObject({ actionName: 'Check out', status: 'blocked', refusedBecause: ['Your cart is empty.'] });
      expect(refused!.changes).toEqual([]);
      expect(added!.changes).toEqual([{ path: 'cart.items', before: 0, after: 1 }]);
      expect(placed).toMatchObject({ status: 'success', movedTo: { surfaceName: 'Thanks' } });
      expect((result.finalState as { cart: { items: number } }).cart.items).toBe(1);
      expect((await repo.list()).length).toBe(before);
      await server.close();
    });

    it('stops at the first refusal when asked, and refuses a batch that does not validate', async () => {
      const { client, server } = await setup();
      const stopped = await walk(client, {
        blank: true,
        operations: cartOps,
        steps: [{ actionRef: 'checkout' }, { actionRef: 'add' }],
        stopOnBlocked: true
      });
      expect(stopped.steps).toHaveLength(1);
      expect(stopped.notRun).toBe(1);

      const invalid = await walk(client, {
        blank: true,
        operations: [
          ...cartOps,
          {
            kind: 'add_action_rule',
            surfaceRef: 'cart',
            actionRef: 'add',
            rule: {
              category: 'validation',
              description: 'Bad path.',
              condition: { left: 'cart.nothing', operator: 'equals', right: 0 },
              effect: { type: 'block_action', reason: 'x', description: 'x' }
            }
          }
        ],
        steps: [{ actionRef: 'add' }]
      });
      expect(invalid.ok).toBe(false);
      expect(invalid.errors?.join('\n')).toContain('cart.nothing');
      expect(invalid.steps).toBeUndefined();
      await server.close();
    });

    it('keeps a model across calls: ids replay, a later batch addresses an earlier one, scenarios and model check run in memory', async () => {
      const { client, server, repo } = await setup();
      const before = (await repo.list()).length;
      type Batch = { ok: boolean; batch: { refs: Record<string, string>; mintedIds: string[]; created: { op: number; kind: string; id: string }[]; scenarios?: { run: number; failed: unknown[] } } };
      const first = (await walk(client, { blank: true, operations: cartOps })) as unknown as Batch;
      expect(first.ok).toBe(true);
      const checkoutId = first.batch.refs.checkout!;

      // A second batch, stored model first, then the new operation that names an
      // action of the first batch by its id: the ids replay, so it resolves.
      const scenarioOp = {
        kind: 'add_scenario',
        surfaceId: first.batch.refs.cart,
        actionId: checkoutId,
        name: 'Empty cart is refused',
        description: 'Nothing to order.',
        expectedStatus: 'blocked'
      };
      const second = (await walk(client, {
        blank: true,
        operations: [...cartOps, scenarioOp],
        mintedIds: first.batch.mintedIds,
        newOperationsFrom: cartOps.length
      })) as unknown as Batch;
      expect(second.ok).toBe(true);
      expect(second.batch.refs.checkout).toBe(checkoutId);
      expect(second.batch.created.map((c) => [c.op, c.kind])).toEqual([[0, 'scenario']]);
      expect(second.batch.scenarios).toMatchObject({ run: 1, failed: [] });
      expect(second.batch.mintedIds.slice(0, first.batch.mintedIds.length)).toEqual(first.batch.mintedIds);

      const full = (await walk(client, {
        blank: true,
        operations: [...cartOps, scenarioOp],
        mintedIds: second.batch.mintedIds,
        runScenarios: true,
        modelCheck: { maxDepth: 3 },
        includeFeature: true
      })) as unknown as {
        scenarios: { run: number; passed: number };
        modelCheck: { statesExplored: number; deadActions: unknown[] };
        feature: { surfaces: { actions: { id: string }[] }[] };
      };
      expect(full.scenarios).toMatchObject({ run: 1, passed: 1 });
      expect(full.modelCheck.statesExplored).toBeGreaterThan(0);
      expect(full.modelCheck.deadActions).toEqual([]);
      expect(full.feature.surfaces.flatMap((s) => s.actions).map((a) => a.id)).toContain(checkoutId);
      expect((await repo.list()).length).toBe(before);

      // Landing the model for real keeps every id it was tried with.
      const created = parseTextContent(
        await client.callTool({ name: 'create_feature', arguments: { name: 'Cart', description: 'A cart.' } })
      ) as { id: string };
      const landed = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId: created.id,
            operations: [...cartOps, scenarioOp],
            mintedIds: second.batch.mintedIds
          }
        })
      ) as { ok: boolean; refs: Record<string, string>; scenarios: { run: number; failed: unknown[] } };
      expect(landed.ok).toBe(true);
      expect(landed.refs).toEqual(second.batch.refs);
      expect(landed.scenarios).toMatchObject({ failed: [] });
      await server.close();
    });

    it('walks a stored feature with a pending change, and the stored feature stays as it was', async () => {
      const { client, server, repo } = await setup();
      const created = parseTextContent(
        await client.callTool({ name: 'create_feature', arguments: { name: 'Cart', description: 'A cart.' } })
      ) as { id: string };
      const built = parseTextContent(
        await client.callTool({ name: 'apply_batch', arguments: { featureId: created.id, operations: cartOps } })
      ) as { refs: Record<string, string> };
      const stored = JSON.stringify(await repo.get(created.id as never));

      // The pending change lifts the rule: the walk shows the feature as it would be.
      const feature = await repo.get(created.id as never);
      const rule = feature!.surfaces.flatMap((s) => s.actions).find((a) => a.name === 'Check out')!.rules[0]!;
      const result = await walk(client, {
        featureId: created.id,
        operations: [
          { kind: 'remove_action_rule', surfaceId: built.refs.cart, actionId: built.refs.checkout, ruleId: rule.id }
        ],
        steps: [{ actionId: built.refs.checkout }]
      });
      expect(result.steps![0]!.status).toBe('success');
      expect(JSON.stringify(await repo.get(created.id as never))).toBe(stored);

      const unknown = (await client.callTool({
        name: 'simulate_steps',
        arguments: { featureId: created.id, steps: [{ actionId: 'nope' }] }
      })) as { isError?: boolean; content: { text: string }[] };
      expect(unknown.isError).toBe(true);
      expect(unknown.content[0]!.text).toContain('Check out');
      await server.close();
    });

    it('reads the rest of the project only when something runs', async () => {
      const { client, server, repo } = await setup();
      const created = parseTextContent(
        await client.callTool({
          name: 'create_project',
          arguments: {
            name: 'Shop',
            description: 'Two features',
            features: [
              { name: 'Cart', description: 'The cart' },
              { name: 'Stock', description: 'The stock' }
            ]
          }
        })
      ) as { features: readonly { id: string }[] };
      const [cart, stock] = created.features.map((f) => f.id);
      const built = await walk(client, { featureId: cart, operations: cartOps, includeFeature: true });
      expect(built.ok).toBe(true);
      const read: string[] = [];
      const get = repo.get.bind(repo);
      repo.get = async (id) => {
        read.push(String(id));
        return get(id);
      };

      const computed = await walk(client, { featureId: cart, operations: cartOps, includeFeature: true });
      expect(computed.ok).toBe(true);
      expect(read).not.toContain(stock);

      await walk(client, { featureId: cart, operations: cartOps, steps: [{ actionRef: 'add' }] });
      expect(read).toContain(stock);
      await server.close();
    });
  });

  describe('batch cross-references', () => {
    it('resolves valueSetRef and dependencyRef to what an earlier op of the batch created', async () => {
      const { client, server, repo } = await setup();
      const created = parseTextContent(
        await client.callTool({ name: 'create_feature', arguments: { name: 'Refs', description: 'x' } })
      ) as { id: string };
      const r = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId: created.id,
            operations: [
              { kind: 'add_surface', ref: 's', name: 'S', type: 'screen', description: 'x' },
              { kind: 'add_value_set', ref: 'prio', name: 'Priority', description: 'x', values: ['low', 'high'] },
              { kind: 'add_state_definition', surfaceRef: 's', path: 'task.priority', type: 'enum', valueSetRef: 'prio', defaultValue: 'low', description: 'x' },
              { kind: 'add_state_definition', surfaceRef: 's', path: 'task.sent', type: 'boolean', defaultValue: false, description: 'x' },
              { kind: 'add_dependency', ref: 'mail', name: 'Mailer', dependencyKind: 'service', description: 'x', operations: [{ name: 'send', description: 'x', failureModes: ['timeout'], timeout: 5 }] },
              { kind: 'add_action', ref: 'a', surfaceRef: 's', name: 'Send', intent: 'x' },
              { kind: 'add_action_rule', surfaceRef: 's', actionRef: 'a', rule: { category: 'business', description: 'x', effect: { type: 'allow_action', description: 'x' } } },
              { kind: 'add_effect', surfaceRef: 's', actionRef: 'a', effect: { type: 'invoke_operation', dependencyRef: 'mail', operation: 'send', resultPath: 'task.sent', resultValue: true, description: 'x' } }
            ]
          }
        })
      ) as { ok: boolean; refs: Record<string, string>; validation?: { errors: string[] } };
      expect(r.validation?.errors ?? []).toEqual([]);
      expect(r.ok).toBe(true);
      const feature = await repo.get(created.id as never);
      const state = feature!.surfaces[0]!.stateDefinitions.find((d) => String(d.path) === 'task.priority') as unknown as Record<string, unknown>;
      expect(state.valueSetId).toBe(r.refs.prio);
      expect('valueSetRef' in state).toBe(false);
      const effect = feature!.surfaces[0]!.actions[0]!.effects[0] as unknown as Record<string, unknown>;
      expect(effect.dependencyId).toBe(r.refs.mail);

      const unknown = (await client.callTool({
        name: 'apply_batch',
        arguments: { featureId: created.id, operations: [{ kind: 'add_state_definition', surfaceId: r.refs.s, path: 'task.x', type: 'enum', valueSetRef: 'nope', defaultValue: 'a', description: 'x' }] }
      })) as { isError?: boolean; content: { text: string }[] };
      expect(unknown.isError).toBe(true);
      expect(unknown.content[0]!.text).toContain('unknown valueSetRef "nope"');
      await server.close();
    });
  });

  describe('project-wide behavior', () => {
    type Batch = { ok: boolean; refs: Record<string, string>; errors?: string[]; validation?: { errors: string[] } };
    // A shop: the cart counts items, the stock counts what is left; nothing may
    // be in carts that the stock does not hold. Neither feature can say that alone.
    const shop = async (client: Client) => {
      const created = parseTextContent(
        await client.callTool({
          name: 'create_project',
          arguments: {
            name: 'Shop',
            description: 'x',
            features: [
              { name: 'Cart', description: 'x' },
              { name: 'Stock', description: 'x' }
            ]
          }
        })
      ) as { id: string; features: readonly { id: string }[] };
      const [cartId, stockId] = created.features.map((f) => f.id);
      const cart = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId: cartId,
            operations: [
              { kind: 'add_surface', ref: 's', name: 'Cart', type: 'screen', description: 'x' },
              { kind: 'add_state_definition', surfaceRef: 's', path: 'cart.items', type: 'number', defaultValue: 0, description: 'x' },
              { kind: 'add_action', ref: 'add', surfaceRef: 's', name: 'Add item', intent: 'x' },
              { kind: 'add_action_rule', surfaceRef: 's', actionRef: 'add', rule: { category: 'business', description: 'x', effect: { type: 'allow_action', description: 'x' } } },
              { kind: 'add_effect', surfaceRef: 's', actionRef: 'add', effect: { type: 'set_state', path: 'cart.items', value: { kind: 'add', left: { kind: 'state', path: 'cart.items' }, right: { kind: 'literal', value: 1 } }, description: 'x' } }
            ]
          }
        })
      ) as Batch;
      const stock = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId: stockId,
            operations: [
              { kind: 'add_surface', ref: 's', name: 'Stock', type: 'screen', description: 'x' },
              { kind: 'add_state_definition', surfaceRef: 's', path: 'stock.left', type: 'number', defaultValue: 2, description: 'x' }
            ]
          }
        })
      ) as Batch;
      return { projectId: created.id, cartId: cartId!, stockId: stockId!, cart: cart.refs, stock: stock.refs };
    };
    const projectBatch = async (client: Client, projectId: string, operations: unknown[], dryRun = false) =>
      parseTextContent(
        await client.callTool({ name: 'apply_project_batch', arguments: { projectId, operations, dryRun } })
      ) as { ok: boolean; refs: Record<string, string>; errors?: string[]; warnings?: string[] };
    const invariantsOf = async (client: Client, projectId: string) =>
      (
        parseTextContent(await client.callTool({ name: 'get_project', arguments: { projectId } })) as {
          projectInvariants?: { id: string }[];
        }
      ).projectInvariants;
    const fits = {
      name: 'Carts fit the stock',
      description: 'x',
      message: 'More items in the cart than in stock.',
      condition: { left: 'cart.items', operator: 'lower_or_equal', right: { kind: 'state', path: 'stock.left' } }
    };

    it('declares a cross-feature invariant, and a walk refuses the step that breaks it', async () => {
      const { client, server } = await setup();
      const { projectId, cartId, cart } = await shop(client);
      const dry = await projectBatch(client, projectId, [{ kind: 'add_project_invariant', ref: 'fit', invariant: fits }], true);
      expect(dry.ok).toBe(true);
      expect((await invariantsOf(client, projectId)) ?? []).toHaveLength(0);

      const saved = await projectBatch(client, projectId, [{ kind: 'add_project_invariant', ref: 'fit', invariant: fits }]);
      expect(saved.ok).toBe(true);
      expect((await invariantsOf(client, projectId))?.map((i) => String(i.id))).toEqual([saved.refs.fit]);

      const walk = parseTextContent(
        await client.callTool({
          name: 'simulate_steps',
          arguments: { featureId: cartId, steps: [{ actionId: cart.add }, { actionId: cart.add }, { actionId: cart.add }] }
        })
      ) as {
        steps: { status: string; refusedBecause: string[]; changes: unknown[]; rejectedChanges?: unknown[] }[];
        projectInvariantsChecked: number;
        finalState: { cart: { items: number } };
      };
      expect(walk.projectInvariantsChecked).toBe(1);
      expect(walk.steps.map((s) => s.status)).toEqual(['success', 'success', 'blocked']);
      expect(walk.steps[2]!.refusedBecause.join()).toContain('More items in the cart than in stock.');
      // The refused step changed nothing; what it tried is shown apart.
      expect(walk.steps[2]!.changes).toEqual([]);
      expect(walk.steps[2]!.rejectedChanges).toEqual([{ path: 'cart.items', before: 2, after: 3 }]);
      expect(walk.finalState.cart.items).toBe(2);

      // A model check of the feature alone finds the same counterexample.
      const checked = parseTextContent(
        await client.callTool({ name: 'model_check', arguments: { featureId: cartId, maxDepth: 4 } })
      ) as {
        invariantViolations: { invariantName: string; path: string[] }[];
      };
      expect(checked.invariantViolations.map((v) => v.invariantName)).toEqual(['Carts fit the stock']);
      expect(checked.invariantViolations[0]!.path).toHaveLength(3);
      // Without a proof module, nothing is said about proofs: the exploration stands alone.
      expect((checked as { proof?: unknown }).proof).toBeUndefined();
      const gaps = parseTextContent(
        await client.callTool({ name: 'get_spec_gaps', arguments: { featureId: cartId } })
      ) as { proof?: unknown; gaps: { code: string }[] };
      expect(gaps.proof).toBeUndefined();
      expect(gaps.gaps.some((g) => g.code.startsWith('proof:') || g.code === 'solver-unavailable')).toBe(false);
      await server.close();
    });

    it('refuses an invariant that reads what no feature declares, or a parameter, and changes nothing', async () => {
      const { client, server } = await setup();
      const { projectId } = await shop(client);
      const unknown = await projectBatch(client, projectId, [
        { kind: 'add_project_invariant', invariant: { ...fits, condition: { left: 'cart.ghost', operator: 'exists' } } }
      ]);
      expect(unknown.ok).toBe(false);
      expect(unknown.errors!.join()).toContain('reads state "cart.ghost", which no feature of the project declares');
      const param = await projectBatch(client, projectId, [
        { kind: 'add_project_invariant', invariant: { ...fits, condition: { left: { kind: 'param', name: 'qty' }, operator: 'exists' } } }
      ]);
      expect(param.errors!.join()).toContain('has no parameter in scope');
      expect((await invariantsOf(client, projectId)) ?? []).toHaveLength(0);
      await server.close();
    });

    it('declares a canonical state variable once, owned by a real surface', async () => {
      const { client, server } = await setup();
      const { projectId, cartId, cart } = await shop(client);
      const owner = { featureId: cartId, surfaceId: cart.s };
      const ok = await projectBatch(client, projectId, [
        { kind: 'add_state_variable', ref: 'v', path: 'cart.items', type: 'number', defaultValue: 0, description: 'x', owner }
      ]);
      expect(ok.ok).toBe(true);
      const twice = await projectBatch(client, projectId, [
        { kind: 'add_state_variable', path: 'cart.items', type: 'number', defaultValue: 0, description: 'x', owner }
      ]);
      expect(twice.errors!.join()).toContain('declared twice');
      const ghost = await projectBatch(client, projectId, [
        { kind: 'add_state_variable', path: 'cart.total', type: 'number', defaultValue: 0, description: 'x', owner: { featureId: cartId, surfaceId: 'nope' } }
      ]);
      expect(ghost.errors!.join()).toContain('is not a surface of a project feature');
      await server.close();
    });

    it('returns the generated types as source when no path is given, writing nothing', async () => {
      const { client, server } = await setup();
      const { cartId } = await shop(client);
      const out = parseTextContent(
        await client.callTool({ name: 'generate_types', arguments: { featureId: cartId } })
      ) as { ok: boolean; source: string; stats: { statePaths: number } };
      expect(out.ok).toBe(true);
      expect(out.source).toContain("'cart.items'");
      expect(out.stats.statePaths).toBe(1);
      await server.close();
    });

    it('sets and clears the scope fence of a feature through apply_batch', async () => {
      const { client, server, repo } = await setup();
      const { cartId } = await shop(client);
      const set = parseTextContent(
        await client.callTool({
          name: 'apply_batch',
          arguments: {
            featureId: cartId,
            operations: [
              { kind: 'set_non_goals', nonGoals: ['No wish list'] },
              { kind: 'set_expected_actions', expectedActions: ['Add item', 'Remove item'] }
            ]
          }
        })
      ) as Batch;
      expect(set.ok).toBe(true);
      const feature = (await repo.get(cartId as never)) as unknown as { nonGoals?: string[]; expectedActions?: string[] };
      expect(feature.nonGoals).toEqual(['No wish list']);
      expect(feature.expectedActions).toEqual(['Add item', 'Remove item']);
      const gaps = parseTextContent(
        await client.callTool({ name: 'get_spec_gaps', arguments: { featureId: cartId } })
      ) as { gaps: { reason: string }[] };
      expect(JSON.stringify(gaps)).toContain('Remove item');
      await client.callTool({
        name: 'apply_batch',
        arguments: { featureId: cartId, operations: [{ kind: 'set_non_goals', nonGoals: [] }] }
      });
      expect(((await repo.get(cartId as never)) as unknown as { nonGoals?: string[] }).nonGoals).toBeUndefined();
      await server.close();
    });
  });
});
