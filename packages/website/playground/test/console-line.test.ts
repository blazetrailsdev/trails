import { describe, expect, it, vi } from "vitest";
import { consoleLine } from "@blazetrails/browser-runtime/modules.ts";

vi.mock("virtual:trails-package-urls", () => ({ default: {} }));

function console() {
  const kept: Record<string, unknown> = {};
  return (code: string): Promise<unknown> => {
    const scope = { ...kept, __keep: (vars: Record<string, unknown>) => Object.assign(kept, vars) };
    const run = new Function(...Object.keys(scope), `return ${consoleLine(code)}`);
    return run(...Object.values(scope));
  };
}

describe("consoleLine", () => {
  it("answers a single expression", async () => {
    expect(await console()("1 + 2")).toBe(3);
  });

  it("answers the last expression statement of a block, awaited", async () => {
    const run = console();
    expect(
      await run("const t = { errors: ['x'] }; [await Promise.resolve(true), t.errors]"),
    ).toEqual([true, ["x"]]);
  });

  it("keeps top-level declarations for the next input", async () => {
    const run = console();
    await run("const t = { n: 1 }; let { n: u } = t; function f() { return 2 } class K {}");
    expect(await run("[t.n, u, f(), new K() instanceof K]")).toEqual([1, 1, 2, true]);
  });

  it("keeps a top-level return", async () => {
    expect(await console()("const a = 4; return a * 2")).toBe(8);
  });
});
