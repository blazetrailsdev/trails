import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { parse } from "yaml";

export const ROOT = getPath().resolve(import.meta.dirname, "../..");

export type Ranges = Record<string, string>;

export interface Manifest {
  /** The manifest's directory relative to the root; `.` for the root's own. */
  dir: string;
  json: {
    name: string;
    private?: boolean;
    dependencies?: Ranges;
    devDependencies?: Ranges;
    optionalDependencies?: Ranges;
    peerDependencies?: Ranges;
  };
}

export const DECLARED = ["dependencies", "devDependencies", "optionalDependencies"] as const;
export const PUBLISHED = ["dependencies", "peerDependencies", "optionalDependencies"] as const;

export const readRoot = (path: string): Promise<string> =>
  getFs().readFile(getPath().join(ROOT, path), "utf-8");

interface LockImporter {
  [field: string]: Record<string, { version: string }> | undefined;
}

let parsed: Promise<Record<string, LockImporter>> | undefined;

const importers = (): Promise<Record<string, LockImporter>> =>
  (parsed ??= readRoot("pnpm-lock.yaml").then(
    (text) => (parse(text) as { importers: Record<string, LockImporter> }).importers,
  ));

/** Every workspace manifest: `pnpm-lock.yaml` names one importer for each. */
export async function manifests(): Promise<Manifest[]> {
  return Promise.all(
    Object.keys(await importers()).map(async (dir) => ({
      dir,
      json: JSON.parse(await readRoot(`${dir}/package.json`)) as Manifest["json"],
    })),
  );
}

/** Dependency name → every version `pnpm install` links for it, in any importer. */
export async function installedVersions(): Promise<Map<string, Set<string>>> {
  const versions = new Map<string, Set<string>>();
  for (const importer of Object.values(await importers()))
    for (const field of DECLARED)
      for (const [name, { version }] of Object.entries(importer[field] ?? {})) {
        if (version.startsWith("link:")) continue;
        // `7.3.1(@types/node@26.6.11)`, or `typescript@5.9.3` for an npm: alias.
        const bare = version.replace(/\(.*$/, "").replace(/^.+@/, "");
        versions.set(name, (versions.get(name) ?? new Set()).add(bare));
      }
  return versions;
}
