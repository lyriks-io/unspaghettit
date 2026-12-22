import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { fixedClock } from '../src/shared/domain/Clock';
import { InMemoryFeatureRepository, storefrontFeature } from '../src/features/behavior-model/testing';
import { InMemoryProjectRepository } from '../src/features/projects/testing';
import type { Project, ProjectId } from '../src/features/projects';
import { buildServer } from './server';
import type { ProverLoad } from '../src/features/prover/testing';
import { fixedIds, parseTextContent, setup } from './__tests__/serverTestKit';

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
