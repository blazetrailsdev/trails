import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CallSite, ParamInfo } from "@blazetrails/parity/types";

const output = vi.hoisted(() => ({ dir: "" }));
vi.mock("../../lib/api-compare/config.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api-compare/config.js")>()),
  get OUTPUT_DIR() {
    return output.dir;
  },
}));

import { main } from "../../lib/api-compare/compare.js";

const PKG = "activemodel";

function mismatches(ruby: Partial<CallSite>, ts: Partial<CallSite>) {
  const entity = (name: string, file: string, method: string, site: Partial<CallSite>) => ({
    name,
    fqn: name,
    file,
    includes: [],
    extends: [],
    classMethods: [],
    instanceMethods: [
      {
        name: method,
        visibility: "public",
        params: [],
        file,
        line: 2,
        calls: ["point"],
        callArgs: [{ name: "point", args: [], flags: ["block"], ...site }],
      },
    ],
  });
  const write = (name: string, classes: object) =>
    fs.writeFileSync(
      path.join(output.dir, name),
      JSON.stringify({ packages: { [PKG]: { classes, modules: {} } } }),
    );
  write("rails-api.json", { Hiker: entity("Hiker", "hiker.rb", "walk", ruby) });
  write("ts-api.json", { "hiker.ts:Hiker": entity("Hiker", "hiker.ts", "walk", ts) });
  main();
  const file = path.join(output.dir, "call-arg-mismatches.json");
  return JSON.parse(fs.readFileSync(file, "utf-8")).mismatches.map(
    (m: { call: string; tsArgs: string[] }) => [m.call, m.tsArgs],
  );
}

describe("compare.ts --calls over a call into an installed package", () => {
  const argv = process.argv;
  const progname = (kind: ParamInfo["kind"]): ParamInfo[] => [
    { name: "progname", kind },
    { name: "block", kind: "optional" },
  ];

  beforeEach(() => {
    output.dir = fs.mkdtempSync(path.join(os.tmpdir(), "compare-installed-"));
    process.argv = ["node", "compare-under-test", "--calls", "--package", PKG];
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    process.argv = argv;
    vi.restoreAllMocks();
    fs.rmSync(output.dir, { recursive: true, force: true });
  });

  it("drops the padding of a parameter the callee's .d.ts defaults", () => {
    expect(mismatches({}, { args: ["nil"], installedParams: progname("optional") })).toEqual([]);
  });

  it("reports a nil passed to a parameter the callee's .d.ts requires", () => {
    expect(mismatches({}, { args: ["nil"], installedParams: progname("required") })).toEqual([
      ["point", ["nil"]],
    ]);
  });

  it("reports the padding of a callee nothing declares", () => {
    expect(mismatches({}, { args: ["nil"] })).toEqual([["point", ["nil"]]]);
  });
});
