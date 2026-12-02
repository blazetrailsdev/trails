const MOVES: readonly (readonly [string, string])[] = [
  ["packages/parity/lib/api-compare/", "scripts/api-compare/"],
  ["packages/parity/lib/test-compare/", "scripts/test-compare/"],
  ["packages/parity/lib/sync-stats/", "scripts/sync-stats/"],
  ["packages/parity/lib/", "scripts/parity/"],
  ["packages/parity/eslint/", "eslint/"],
];

/**
 * Where a repo-relative parity path lived before the tooling moved into
 * `packages/parity`, or null for a path the move did not touch. A gate that
 * reads a register at the merge-base falls back to this, so a base older than
 * the move still supplies its register.
 */
export function preMovePath(file: string): string | null {
  for (const [now, was] of MOVES) {
    if (file.startsWith(now)) return was + file.slice(now.length);
  }
  return null;
}
