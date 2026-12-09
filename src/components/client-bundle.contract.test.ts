import { describe, expect, it } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/**
 * Server-only modules must stay out of the browser bundle. `env.ts` validates
 * process.env with zod (about 24 kB gzipped) and `redis.ts` is the cache client; a
 * client component that imports either, even through another module, ships both to
 * every visitor. This walks the real (non type-only) imports of every client component.
 */
const SRC = resolve(import.meta.dir, '..');
const SERVER_ONLY = ['lib/env.ts', 'lib/redis.ts', 'lib/coingecko.ts', 'lib/jupiter.ts', 'lib/helius.ts'];

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function resolveImport(from: string, specifier: string): string | null {
  const base = specifier.startsWith('@/')
    ? join(SRC, specifier.slice(2))
    : specifier.startsWith('.')
      ? resolve(dirname(from), specifier)
      : null;
  if (!base) return null;
  for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/** Imports that survive compilation: `import type` and all-`type` specifier lists are erased. */
function runtimeImports(file: string): string[] {
  const source = readFileSync(file, 'utf8');
  const found: string[] = [];
  const statement = /(?:import|export)\s+(type\s+)?([^'";]*?)\s*from\s*['"]([^'"]+)['"]/g;
  for (const match of source.matchAll(statement)) {
    if (match[1]) continue;
    const named = match[2].match(/\{([^}]*)\}/);
    const onlyTypes =
      named !== null &&
      match[2].trim().startsWith('{') &&
      named[1].split(',').every((name) => name.trim() === '' || name.trim().startsWith('type '));
    if (onlyTypes) continue;
    const target = resolveImport(file, match[3]);
    if (target) found.push(target);
  }
  return found;
}

function reachableFrom(entry: string): Map<string, string> {
  const cameFrom = new Map<string, string>([[entry, '']]);
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.shift() as string;
    for (const next of runtimeImports(file)) {
      if (!cameFrom.has(next)) {
        cameFrom.set(next, file);
        queue.push(next);
      }
    }
  }
  return cameFrom;
}

const clientComponents = walk(join(SRC, 'components')).filter((file) =>
  /^\s*['"]use client['"]/.test(readFileSync(file, 'utf8')),
);

describe('client bundle', () => {
  it('finds the client components', () => {
    expect(clientComponents.length).toBeGreaterThan(10);
  });

  for (const component of clientComponents) {
    it(`${component.replace(`${SRC}/`, '')} pulls no server-only module into the browser`, () => {
      const cameFrom = reachableFrom(component);
      const chains = SERVER_ONLY.map((file) => join(SRC, file))
        .filter((file) => cameFrom.has(file))
        .map((file) => {
          const chain = [file];
          while (cameFrom.get(chain[0])) chain.unshift(cameFrom.get(chain[0]) as string);
          return chain.map((step) => step.replace(`${SRC}/`, '')).join(' -> ');
        });

      expect(chains).toEqual([]);
    });
  }
});
