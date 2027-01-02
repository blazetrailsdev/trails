import { readFile } from "node:fs/promises";
import { join } from "node:path";
import * as ts from "typescript-5";
import { expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");

it("names no optional peer in a file the config entry reaches", async () => {
  const manifest = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8")) as {
    peerDependenciesMeta: Record<string, { optional?: boolean }>;
  };
  const peers = Object.entries(manifest.peerDependenciesMeta)
    .filter(([, { optional }]) => optional)
    .map(([name]) => name);
  expect(peers).not.toEqual([]);

  const reached = new Set([join(ROOT, "lib/config.ts")]);
  const named: string[] = [];
  for (const file of reached) {
    const { importedFiles } = ts.preProcessFile(await readFile(file, "utf8"), true, true);
    for (const { fileName } of importedFiles) {
      if (fileName.startsWith(".")) {
        reached.add(join(file, "..", fileName.replace(/\.js$/, ".ts")));
      } else if (peers.some((peer) => fileName === peer || fileName.startsWith(`${peer}/`))) {
        named.push(`${file.slice(ROOT.length + 1)}: ${fileName}`);
      }
    }
  }
  expect(reached.size).toBeGreaterThan(1);
  expect(named).toEqual([]);
});
