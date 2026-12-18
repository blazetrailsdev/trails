import { describe, it, expect } from "vitest";
import { GATES, runGates } from "../../lib/api-compare/post-compare-gates.js";

describe("post-compare gates", () => {
  it("names each gate by the script its CLI runs", () => {
    expect(GATES.map(([name]) => name)).toEqual([
      "extra-surface.ts",
      "lint-call-args.ts",
      "lint-extra-surface-ratchet.ts",
      "report-void-returns.ts",
      "lint-unexported.ts",
      "lint-inlined-from.ts",
      "lint-naming-shape.ts",
    ]);
  });

  it("refuses a script it does not run", async () => {
    const manifests = { ts: { packages: {} }, ruby: { packages: {} } } as never;
    await expect(runGates(["scripts/nope.ts"], manifests)).rejects.toThrow(
      "post-compare gates: no gate nope.ts",
    );
  });
});
