import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MethodInfo, ParamInfo } from "@blazetrails/parity/types";

const output = vi.hoisted(() => ({ dir: "" }));
vi.mock("../../lib/api-compare/config.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api-compare/config.js")>()),
  get OUTPUT_DIR() {
    return output.dir;
  },
}));

import { main } from "../../lib/api-compare/compare.js";

const PKG = "connection-pool";
const argv = process.argv;
const required = (name: string): ParamInfo => ({ name, kind: "required" });

function entity(name: string, file: string, methods: Record<string, ParamInfo[]>, more = {}) {
  const instanceMethods: MethodInfo[] = Object.entries(methods).map(([method, params]) => ({
    name: method,
    visibility: "public",
    params,
    file,
  }));
  return { name, file, includes: [], extends: [], instanceMethods, classMethods: [], ...more };
}

function arity(
  ruby: Record<string, ParamInfo[]>,
  ts: Record<string, ParamInfo[]>,
  more = {},
  notes?: string,
): { compared: number; names: string[] } {
  const write = (name: string, packages: unknown) =>
    fs.writeFileSync(path.join(output.dir, name), JSON.stringify({ packages }));
  const pool = entity("Pool", "pool.rb", ruby);
  if (notes) for (const m of pool.instanceMethods) m.notes = notes;
  write("rails-api.json", {
    [PKG]: { classes: { Pool: { ...pool, fqn: "Pool" } }, modules: {} },
  });
  write("ts-api.json", {
    [PKG]: {
      classes: { "pool.ts:Pool": entity("Pool", "pool.ts", ts, more) },
      modules: { "mixin.ts:Mixin": entity("Mixin", "mixin.ts", { reap: [required("seconds")] }) },
    },
    "ruby-compat": {
      classes: { "base.ts:Base": entity("Base", "base.ts", { lease: [required("timeout")] }) },
      modules: {
        "size.ts:Sizes": entity("Sizes", "size.ts", { size: [required("value")] }),
        "lease.ts:Leases": entity("Leases", "lease.ts", { lease: [] }),
      },
    },
  });
  main();
  const report = JSON.parse(
    fs.readFileSync(path.join(output.dir, "arity-mismatches.json"), "utf-8"),
  ) as { compared: number; mismatches: { rubyName: string }[] };
  return { compared: report.compared, names: report.mismatches.map((m) => m.rubyName) };
}

describe("compare.ts, the signatures a pair's arity is checked against", () => {
  beforeEach(() => {
    output.dir = fs.mkdtempSync(path.join(os.tmpdir(), "compare-arity-"));
    process.argv = ["node", "compare-under-test", "--package", PKG];
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    process.argv = argv;
    vi.restoreAllMocks();
    fs.rmSync(output.dir, { recursive: true, force: true });
  });

  it("does not count a reader as compared because a dependency declares its name", () => {
    expect(arity({ size: [] }, { size: [] })).toEqual({ compared: 0, names: [] });
  });

  it("does not credit a 0-argument port with a dependency's homonym", () => {
    expect(arity({ size: [required("unit")] }, { size: [] })).toEqual({
      compared: 1,
      names: ["size"],
    });
  });

  it("finds the signature behind a re-export binding in the package's own mixin file", () => {
    expect(arity({ reap: [required("seconds")] }, { reap: [] })).toEqual({
      compared: 1,
      names: [],
    });
  });

  it("does not hold a class_attribute reader to a homonym's signature", () => {
    const more = { superclass: "Base" };
    expect(arity({ lease: [] }, {}, more).names).toEqual(["lease"]);
    expect(arity({ lease: [] }, {}, more, "class_attribute").names).toEqual([]);
  });

  it("finds the signature of a method the class inherits from a dependency", () => {
    expect(arity({ lease: [required("timeout")] }, {}, { superclass: "Base" })).toEqual({
      compared: 1,
      names: [],
    });
  });

  it("asks no original of an own dup() that runs a copy hook", () => {
    const hook = { initialize_dup: [required("other")] };
    expect(arity(hook, { dup: [] })).toEqual({ compared: 0, names: [] });
    expect(arity(hook, { dup: [required("other")] })).toEqual({ compared: 1, names: [] });
    expect(arity(hook, { initializeDup: [] })).toEqual({ compared: 1, names: ["initialize_dup"] });
  });
});
