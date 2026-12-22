import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The dashboard runs in the browser, and Vite's dev server serves its modules one by
 * one: a page whose static imports reach a Node builtin (node:fs, node:crypto...)
 * fails to load there, although the production build tree-shakes it away and passes.
 * This walks the static imports of every page and of the browser composition root and
 * fails on the first Node builtin it reaches.
 */
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const ALIASES: Record<string, string> = {
  $features: 'src/features',
  $shared: 'src/shared',
  $composition: 'src/composition',
  $lib: 'src/lib'
};
const BUILTIN = /^(node:|fs$|path$|os$|crypto$|child_process$|url$|module$)/;
// A page that already reached Node before the public entries existed: it runs the
// scenario runner, which keys its cache with node:crypto, in the browser.
const KNOWN = new Set(['src/routes/projects/[id]/mcp/+page.svelte']);

const resolveSpec = (from: string, spec: string): string | null => {
  const alias = Object.keys(ALIASES).find((a) => spec === a || spec.startsWith(`${a}/`));
  let base: string;
  if (alias) base = join(ROOT, ALIASES[alias]!, spec.slice(alias.length));
  else if (spec.startsWith('.')) base = resolve(dirname(from), spec);
  else return null;
  for (const ext of ['', '.ts', '.js', '/index.ts']) {
    const file = base + ext;
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
};

const runtimeImports = (file: string): string[] => {
  let code = readFileSync(file, 'utf8');
  if (file.endsWith('.svelte'))
    code = [...code.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
  const specs: string[] = [];
  const statement =
    /(?:^|\n)\s*(?:import|export)\s+(type\s+)?([^;'"]*?\bfrom\s*)?['"]([^'"]+)['"]/g;
  for (const [, typeOnly, clause, spec] of code.matchAll(statement)) {
    if (typeOnly) continue;
    if (clause && /^\{\s*(type\s+[\w$]+\s*(as\s+[\w$]+)?\s*,?\s*)+\}\s*from$/.test(clause.trim()))
      continue;
    specs.push(spec!);
  }
  return specs;
};

/** The chain from `entry` to the first Node builtin it reaches, or null. */
const nodeReach = (entry: string): string | null => {
  const parent = new Map<string, string | null>([[entry, null]]);
  const queue = [entry];
  while (queue.length) {
    const file = queue.shift()!;
    for (const spec of runtimeImports(file)) {
      if (BUILTIN.test(spec)) {
        const chain = [spec];
        for (let at: string | null = file; at; at = parent.get(at) ?? null)
          chain.unshift(relative(ROOT, at));
        return chain.join(' -> ');
      }
      const next = resolveSpec(file, spec);
      if (next && !parent.has(next)) {
        parent.set(next, file);
        queue.push(next);
      }
    }
  }
  return null;
};

const pages = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return pages(path);
    return /^\+(page|layout)(\.svelte|\.ts)$/.test(name) ? [path] : [];
  });

describe('the browser loads no Node module', () => {
  it('reaches no Node builtin from the browser composition root', () => {
    for (const root of ['browserContainer.ts', 'browserDependencies.ts'])
      expect(nodeReach(join(ROOT, 'src/composition', root))).toBeNull();
  });

  it('reaches no Node builtin from any page', () => {
    const reaching = pages(join(ROOT, 'src/routes'))
      .filter((page) => !KNOWN.has(relative(ROOT, page)))
      .map(nodeReach)
      .filter((chain) => chain !== null);
    expect(reaching).toEqual([]);
  });

  it('still finds the Node builtin the known page reaches', () => {
    expect(nodeReach(join(ROOT, 'src/routes/projects/[id]/mcp/+page.svelte'))).toMatch(/node:/);
  });
});
