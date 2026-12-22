import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { fixedClock } from '../../src/shared/domain/Clock';
import {
  InMemoryFeatureRepository,
  storefrontFeature
} from '../../src/features/behavior-model/testing';
import { buildServer } from '../server';

/**
 * What the MCP server test files share: a server over an in-memory repository
 * seeded with the storefront feature, a fixed clock and counting ids.
 */
let nextId = 0;
export const fixedIds = () => `test-id-${nextId++}`;
/** Restart the counting ids, as `setup` does. */
export const resetIds = () => {
  nextId = 0;
};

export const setup = async () => {
  resetIds();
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

export const parseTextContent = (result: unknown): unknown => {
  const r = result as { content: readonly { type: string; text: string }[] };
  const first = r.content[0];
  if (!first || first.type !== 'text') throw new Error('expected text content');
  return JSON.parse(first.text);
};

/** The id of the one entity a freshly-seeded test feature carries. */
export const addOrderId = async (
  repo: InMemoryFeatureRepository,
  featureId: string
): Promise<string> => {
  const feature = await repo.get(featureId as never);
  const entity = feature?.entities[0];
  if (!entity) throw new Error(`feature ${featureId} has no entity`);
  return String(entity.id);
};
