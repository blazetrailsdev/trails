import { describe, expect, it } from "vitest";

import { CI_YML, finish, movePrettier, moveRanges, workspaceRange } from "./finish.js";
import { type Manifest, manifests, readRoot } from "./workspace.js";

const manifest = (dir: string, dependencies: Record<string, string>): Manifest => ({
  dir,
  json: { name: dir, dependencies },
});

describe("pnpm deps:finish", () => {
  it("finds nothing to move in the committed tree", async () => {
    expect([...(await finish()).keys()]).toEqual([]);
  });

  it("moves a quoted and a bare range, and leaves what no manifest declares", () => {
    const all = [
      manifest(".", { eslint: "^10.9.0", "typescript-6": "npm:typescript@6.1.0" }),
      manifest("packages/a", { "@types/node": "27.0.0" }),
    ];
    expect(
      moveRanges(
        `version: "0.1.0", "@types/node": "26.0.0", ...(x ? { eslint: "^10.0.3" } : {}), typescript: "6.0.3"`,
        all,
        { "@types/node": "packages/a" },
      ),
    ).toBe(
      `version: "0.1.0", "@types/node": "27.0.0", ...(x ? { eslint: "^10.9.0" } : {}), typescript: "6.1.0"`,
    );
  });

  it("leaves the ranges vite:install passes, which follow the gem", () => {
    const source = `vite: "^8.0.0", "vite-plugin-ruby": "^5.2.5"`;
    const all = [manifest(".", { vite: "^8.9.0", "vite-plugin-ruby": "^5.9.0" })];
    expect(moveRanges(source, all, {})).toBe(source);
  });

  it("reads the owner's range where packages differ", () => {
    const all = [manifest("packages/a", { x: "1.0.0" }), manifest("packages/b", { x: "2.0.0" })];
    expect(workspaceRange("x", all, { x: "packages/b" })).toBe("2.0.0");
    expect(workspaceRange("x", all)).toBeNull();
  });

  it("moves every prettier version in a workflow", () => {
    expect(
      movePrettier("npx --yes prettier@3.1.0 --check .\nnpx --yes prettier@3.1.0 x", "3.2.0"),
    ).toBe("npx --yes prettier@3.2.0 --check .\nnpx --yes prettier@3.2.0 x");
  });
});

describe("ci.yml", () => {
  it("runs the prettier version package.json pins", async () => {
    const pinned = workspaceRange("prettier", await manifests());
    const used = [...(await readRoot(CI_YML)).matchAll(/\bprettier@([^\s"']+)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(0);
    expect([...new Set(used)]).toEqual([pinned]);
  });
});
