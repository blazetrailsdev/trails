import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiManifest, MethodInfo } from "@blazetrails/parity/types";
import { buildReport, tagFailures } from "../../lib/api-compare/extra-surface.js";
import { main } from "../../lib/api-compare/lint-extra-surface-ratchet.js";

const method = (name: string, extra: Partial<MethodInfo> = {}): MethodInfo => ({
  name,
  visibility: "public",
  params: [],
  ...extra,
});

const manifest = (source: "ruby" | "typescript", name: string, methods: MethodInfo[]) => {
  const file = source === "ruby" ? "foo.rb" : "foo.ts";
  const info = { name, file, includes: [], extends: [], classMethods: [] };
  return {
    source,
    generatedAt: "",
    packages: {
      activemodel: { classes: { [name]: { ...info, instanceMethods: methods } }, modules: {} },
    },
  } as ApiManifest;
};

const RUBY = manifest("ruby", "ActiveModel::Foo", [method("bar")]);
const TAG = { noRailsEquivalent: "PERMANENT" };

describe("extra-surface gate", () => {
  let errors: string[];

  beforeEach(() => {
    errors = [];
    vi.stubEnv("API_COMPARE_ALLOW_STALE_BUILD", "1");
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation((line: string) => void errors.push(line));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const gate = async (methods: MethodInfo[], fileNoRailsEquivalent = {}) => {
    const ts = manifest("typescript", "Foo", methods);
    Object.assign(ts.packages.activemodel, { fileNoRailsEquivalent });
    const code = await main([], { ruby: structuredClone(RUBY), ts });
    return { code, output: errors.join("\n") };
  };

  it("fails on a stale @noRailsEquivalent tag", async () => {
    const { code, output } = await gate([method("bar")], { "js-only.ts": "PERMANENT" });
    expect(code).toBe(1);
    expect(output).toContain("1 STALE @noRailsEquivalent tag(s)");
    expect(output).toContain("activemodel  js-only.ts  (file-level tag)");
  });

  it("fails on a redundant @noRailsEquivalent tag", async () => {
    const { code, output } = await gate([method("bar", TAG)]);
    expect(code).toBe(1);
    expect(output).toContain("1 REDUNDANT @noRailsEquivalent tag(s)");
    expect(output).toContain("activemodel  foo.ts  bar");
  });

  it("has no failure for a tag that covers extra surface", () => {
    const ts = manifest("typescript", "Foo", [method("bar"), method("novel", TAG)]);
    const opts = { filterPkg: null, excludeGlobs: [], novelOnly: false, topN: 0 };
    expect(tagFailures(buildReport(RUBY, ts, opts))).toEqual([]);
  });
});
