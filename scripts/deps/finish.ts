import RANGE_OWNERS from "./range-owners.json" with { type: "json" };
import { DECLARED, type Manifest, manifests, readRoot } from "./workspace.js";

type Owners = Record<string, string>;

/** `viteAssets` ranges are the constants of `packages/vite-assets/lib/version.ts`, which mirror the gem's. */
const { trailties, activerecordCli, viteAssets } = RANGE_OWNERS;
const aliases: Owners = RANGE_OWNERS.aliases;

const GENERATORS: Record<string, Owners> = {
  "packages/trailties/lib/generators/trails/app/templates/package.json.tt": trailties,
  "packages/trailties/lib/generators/trails/plugin/templates/package.json.tt": trailties,
  "packages/activerecord-cli/lib/init.ts": activerecordCli,
  "packages/activerecord-cli/lib/new.ts": activerecordCli,
};

export const CI_YML = ".github/workflows/ci.yml";

const RANGE = /(?<=[\s{])("?)([@\w][@\w./-]*)\1: "([~^]?\d+\.\d+\.\d+[^"]*)"/g;

/**
 * The range the manifest that owns `name` declares: the root's, or the one
 * `owners` names. The generators' own tests read the same
 * `range-owners.json`.
 */
export function workspaceRange(
  name: string,
  all: readonly Manifest[],
  owners: Owners = {},
): string | null {
  const json = all.find(({ dir }) => dir === (owners[name] ?? "."))?.json;
  const declared = DECLARED.map((field) => json?.[field]?.[aliases[name] ?? name]);
  return declared.find((range) => range !== undefined)?.replace(`npm:${name}@`, "") ?? null;
}

export function moveRanges(source: string, all: readonly Manifest[], owners: Owners): string {
  return source.replace(RANGE, (whole, quote: string, name: string) => {
    if (Object.hasOwn(viteAssets, name)) return whole;
    const range = workspaceRange(name, all, owners);
    return range === null ? whole : `${quote}${name}${quote}: "${range}"`;
  });
}

export function movePrettier(ciYml: string, version: string): string {
  return ciYml.replace(/(?<=\bnpx --yes prettier@)[^\s"']+/g, version);
}

export async function finish(): Promise<Map<string, string>> {
  const all = await manifests();
  const writes = new Map<string, string>();
  for (const file of [...Object.keys(GENERATORS), CI_YML]) {
    const source = await readRoot(file);
    const moved =
      file === CI_YML
        ? movePrettier(source, workspaceRange("prettier", all)!)
        : moveRanges(source, all, GENERATORS[file]);
    if (moved !== source) writes.set(file, moved);
  }
  return writes;
}
