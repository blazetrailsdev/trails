import { File } from "@blazetrails/ruby-compat/file";
import { expect } from "vitest";

type Manifest = Record<string, Record<string, string> | undefined>;

const WORKSPACE = File.expandPath("../../../..", import.meta.dirname);

async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await File.readAsync(File.join(WORKSPACE, path))) as T;
}

export async function expectWorkspaceRanges(pkg: Manifest): Promise<void> {
  const { aliases, trailties: owners } = await readJson<
    Record<"aliases" | "trailties", Record<string, string>>
  >("scripts/deps/range-owners.json");
  for (const [name, range] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
    if (name.startsWith("@blazetrails/") || range === "*") continue;
    const owner = await readJson<Manifest>(`${owners[name] ?? "."}/package.json`);
    const key = aliases[name] ?? name;
    const declared = ["dependencies", "devDependencies", "optionalDependencies"]
      .map((field) => owner[field]?.[key]?.replace(`npm:${name}@`, ""))
      .filter((r) => r != null);
    expect(declared, `${name} in ${owners[name] ?? "the root package.json"}`).toContain(range);
  }
}
