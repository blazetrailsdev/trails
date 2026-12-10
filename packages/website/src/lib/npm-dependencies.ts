/**
 * The npm dependencies a package page lists: every entry of a package's
 * `dependencies`, `optionalDependencies` and `peerDependencies` that is not a
 * trails workspace package. Read from `packages/<pkg>/package.json` at build
 * time, so the list is never hand-maintained.
 */

export type NpmDependencyKind = "dependency" | "optional" | "peer" | "optional peer";

export interface NpmDependency {
  name: string;
  range: string;
  kind: NpmDependencyKind;
}

export interface PackageJsonDeps {
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
}

function isWorkspace(name: string, range: string): boolean {
  return range.startsWith("workspace:") || name.startsWith("@blazetrails/");
}

export function npmDependencies(pkg: PackageJsonDeps): NpmDependency[] {
  const out = new Map<string, NpmDependency>();
  const add = (
    deps: Record<string, string> | undefined,
    kind: (n: string) => NpmDependencyKind,
  ) => {
    for (const [name, range] of Object.entries(deps ?? {})) {
      if (isWorkspace(name, range) || out.has(name)) continue;
      out.set(name, { name, range, kind: kind(name) });
    }
  };
  add(pkg.dependencies, () => "dependency");
  add(pkg.optionalDependencies, () => "optional");
  add(pkg.peerDependencies, (n) =>
    pkg.peerDependenciesMeta?.[n]?.optional === true ? "optional peer" : "peer",
  );
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function npmDependencyLines(deps: NpmDependency[]): string[] {
  const lines = ["## npm dependencies", ""];
  if (deps.length === 0)
    return [...lines, "None: this package depends only on trails packages.", ""];
  return [
    ...lines,
    "| Package | Version | Kind |",
    "| --- | --- | --- |",
    ...deps.map(
      (d) =>
        `| [\`${d.name}\`](https://www.npmjs.com/package/${d.name}) | \`${d.range.replace(/\|/g, "\\|")}\` | ${d.kind} |`,
    ),
    "",
  ];
}
