import { File } from "@blazetrails/ruby-compat/file";
import { expect } from "vitest";

type Manifest = Record<string, Record<string, string> | undefined>;

const WORKSPACE = File.expandPath("../../../..", import.meta.dirname);

const OWNERS: Record<string, string> = {
  "@types/node": "packages/trailties",
  "@parcel/watcher": "packages/listen",
  playwright: "packages/actiontext",
};

const ALIASES: Record<string, string> = { typescript: "typescript-6" };

async function manifest(dir: string): Promise<Manifest> {
  return JSON.parse(await File.readAsync(File.join(WORKSPACE, dir, "package.json"))) as Manifest;
}

export async function expectWorkspaceRanges(pkg: Manifest): Promise<void> {
  for (const [name, range] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
    if (name.startsWith("@blazetrails/") || range === "*") continue;
    const owner = await manifest(OWNERS[name] ?? ".");
    const key = ALIASES[name] ?? name;
    const declared = ["dependencies", "devDependencies", "optionalDependencies"]
      .map((field) => owner[field]?.[key]?.replace(`npm:${name}@`, ""))
      .filter((r) => r != null);
    expect(declared, `${name} in ${OWNERS[name] ?? "the root package.json"}`).toContain(range);
  }
}
