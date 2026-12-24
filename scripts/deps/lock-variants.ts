export const REPAIR = `Take main's lockfile, then let pnpm add only what the manifests ask for:
  git checkout origin/main -- pnpm-lock.yaml && pnpm install --lockfile-only
An importer whose wide range still admits the old version keeps it. Move that one with:
  pnpm update -r --no-save --lockfile-only <package>`;

/**
 * Each of vite and vitest that `snapshots` holds twice, with its variants. Two
 * copies of vitest are two modules, and `declare module "vitest"` augments one.
 * vitepress brings a vite major of its own, so vite may repeat across majors.
 */
export function splitPackages(snapshots: readonly string[]): string[] {
  const groups = new Map<string, string[]>();
  for (const snapshot of snapshots) {
    const [, name, major] = /^(vite|vitest)@(\d+)\./.exec(snapshot) ?? [];
    if (!name) continue;
    const group = name === "vite" ? `vite ${major}` : name;
    groups.set(group, [...(groups.get(group) ?? []), snapshot]);
  }
  return [...groups]
    .filter(([, variants]) => variants.length > 1)
    .map(([group, variants]) => `${group}: ${variants.join(", ")}`);
}
