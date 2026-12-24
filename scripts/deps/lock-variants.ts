import type { Snapshots } from "./workspace.js";

export const REPAIR = `Take main's lockfile, then let pnpm add only what the manifests ask for:
  git checkout origin/main -- pnpm-lock.yaml && pnpm install --lockfile-only
An importer whose wide range still admits the old version keeps it. Move that one with:
  pnpm update -r --no-save --lockfile-only <package>`;

/**
 * Each of vite and vitest that `snapshots` holds twice, with its variants. Two
 * copies of vitest are two modules, and `declare module "vitest"` augments one.
 * The vite that vitepress depends on does not count, unless vitest uses it too.
 */
export function splitPackages(snapshots: Snapshots): string[] {
  const keys = Object.keys(snapshots);
  const vitesOf = (name: string): string[] =>
    keys
      .filter((key) => key.startsWith(`${name}@`))
      .map((key) => `vite@${snapshots[key].dependencies?.vite}`);
  const ours = vitesOf("vitest");
  const exempt = vitesOf("vitepress").filter((key) => !ours.includes(key));
  return ["vite", "vitest"].flatMap((name) => {
    const variants = keys.filter((key) => key.startsWith(`${name}@`) && !exempt.includes(key));
    return variants.length > 1 ? [`${name}: ${variants.join(", ")}`] : [];
  });
}
