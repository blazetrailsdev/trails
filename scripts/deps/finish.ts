import { DECLARED, type Manifest, manifests, readRoot } from "./workspace.js";

/** Files that write a dependency range `pnpm outdated` cannot see. */
const GENERATORS = [
  "packages/trailties/lib/generators/trails/app/templates/package.json.tt",
  "packages/trailties/lib/generators/trails/plugin/templates/package.json.tt",
  "packages/activerecord-cli/lib/init.ts",
  "packages/activerecord-cli/lib/new.ts",
];

export const CI_YML = ".github/workflows/ci.yml";

// A generated app compiles on the root manifest's `typescript-6` alias.
const ALIASES: Record<string, string> = { typescript: "typescript-6" };

// Where packages differ on the operator of one version, the one a template copies.
const OWNERS: Record<string, string> = { playwright: "packages/actiontext" };

const RANGE = /(?<=[\s{])("?)([@\w][@\w./-]*)\1: "([~^]?\d+\.\d+\.\d+[^"]*)"/g;

/** The range the owning manifest (the root's by default) declares, else the one every `packages/*` manifest agrees on. */
export function workspaceRange(name: string, all: readonly Manifest[]): string | null {
  const key = ALIASES[name] ?? name;
  const declared = (of: readonly Manifest[]) => [
    ...new Set(
      of.flatMap(({ json }) =>
        DECLARED.flatMap((field) => json[field]?.[key]?.replace(`npm:${name}@`, "") ?? []),
      ),
    ),
  ];
  const own = declared(all.filter(({ dir }) => dir === (OWNERS[name] ?? ".")));
  const ranges = own.length > 0 ? own : declared(all.filter((m) => m.dir.startsWith("packages/")));
  if (ranges.length > 1) throw new Error(`${name} is declared as ${ranges.join(" and ")}`);
  return ranges[0] ?? null;
}

export function moveRanges(source: string, all: readonly Manifest[]): string {
  return source.replace(RANGE, (whole, quote: string, name: string) => {
    const range = workspaceRange(name, all);
    return range === null ? whole : `${quote}${name}${quote}: "${range}"`;
  });
}

export function movePrettier(ciYml: string, version: string): string {
  return ciYml.replace(/(?<=\bnpx --yes prettier@)[^\s"']+/g, version);
}

export async function finish(): Promise<Map<string, string>> {
  const all = await manifests();
  const writes = new Map<string, string>();
  for (const file of [...GENERATORS, CI_YML]) {
    const source = await readRoot(file);
    const moved =
      file === CI_YML
        ? movePrettier(source, workspaceRange("prettier", all)!)
        : moveRanges(source, all);
    if (moved !== source) writes.set(file, moved);
  }
  return writes;
}
