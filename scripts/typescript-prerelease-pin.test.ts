import { describe, it, expect } from "vitest";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGES = path.join(REPO_ROOT, "packages");

const PRERELEASE = /-(dev|beta|rc|insiders)\b/;

const ALLOWED: ReadonlySet<string> = new Set(["7.1.1-rc"]);

interface Manifest {
  name: string;
  private?: boolean;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

describe("published packages/*/package.json", () => {
  it("never depend on a prerelease typescript", async () => {
    const offenders: string[] = [];
    const used = new Set<string>();
    for (const dir of (await readdir(PACKAGES)).sort()) {
      const source = await readFile(path.join(PACKAGES, dir, "package.json"), "utf8").catch(
        () => null,
      );
      if (source === null) continue;
      const manifest = JSON.parse(source) as Manifest;
      if (manifest.private === true) continue;
      for (const field of ["dependencies", "peerDependencies"] as const) {
        const range = manifest[field]?.typescript;
        if (range === undefined || !PRERELEASE.test(range)) continue;
        if (ALLOWED.has(range)) {
          used.add(range);
          continue;
        }
        offenders.push(`${manifest.name} ${field}.typescript: ${range}`);
      }
    }
    expect(offenders).toEqual([]);
    expect([...ALLOWED].filter((range) => !used.has(range))).toEqual([]);
  });
});
