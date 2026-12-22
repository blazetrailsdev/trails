import { DECLARED, type Manifest, manifests, readRoot } from "./workspace.js";

type Owners = Record<string, string>;

const TRAILTIES: Owners = {
  "@types/node": "packages/trailties",
  "@parcel/watcher": "packages/listen",
  playwright: "packages/actiontext",
};
const ACTIVERECORD_CLI: Owners = { "@types/node": "packages/activerecord-cli" };

const GENERATORS: Record<string, Owners> = {
  "packages/trailties/lib/generators/trails/app/templates/package.json.tt": TRAILTIES,
  "packages/trailties/lib/generators/trails/plugin/templates/package.json.tt": TRAILTIES,
  "packages/activerecord-cli/lib/init.ts": ACTIVERECORD_CLI,
  "packages/activerecord-cli/lib/new.ts": ACTIVERECORD_CLI,
};

export const CI_YML = ".github/workflows/ci.yml";

const ALIASES: Record<string, string> = { typescript: "typescript-6" };

const RANGE = /(?<=[\s{])("?)([@\w][@\w./-]*)\1: "([~^]?\d+\.\d+\.\d+[^"]*)"/g;

/**
 * The range the manifest that owns `name` declares: the root's, or the one
 * `owners` names. The generators' own tests hold their output to the same owners.
 */
export function workspaceRange(
  name: string,
  all: readonly Manifest[],
  owners: Owners = {},
): string | null {
  const json = all.find(({ dir }) => dir === (owners[name] ?? "."))?.json;
  const declared = DECLARED.map((field) => json?.[field]?.[ALIASES[name] ?? name]);
  return declared.find((range) => range !== undefined)?.replace(`npm:${name}@`, "") ?? null;
}

export function moveRanges(source: string, all: readonly Manifest[], owners: Owners): string {
  return source.replace(RANGE, (whole, quote: string, name: string) => {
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
