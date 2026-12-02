import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The repo root has no "type", so without packages/parity/package.json's
// "type": "module" tsx loads sync.ts as CommonJS and CJS-transforms every
// workspace dist/ file it pulls in, which fails on the top-level await in
// @blazetrails/activesupport's dist/yaml.js. typecheck and vitest are both
// ESM, so nothing else notices.
const dir = fileURLToPath(new URL("../../lib/sync-stats/", import.meta.url));

describe("sync-stats module format", () => {
  it("declares ESM so tsx does not CJS-transform the workspace dist graph", async () => {
    const pkg: unknown = JSON.parse(await readFile(`${dir}../../package.json`, "utf8"));
    expect((pkg as { type?: string }).type).toBe("module");
  });

  it("still imports a workspace package, so the ESM marker is load-bearing", async () => {
    const source = await readFile(`${dir}sync.ts`, "utf8");
    expect(source).toMatch(/from "@blazetrails\//);
  });
});
