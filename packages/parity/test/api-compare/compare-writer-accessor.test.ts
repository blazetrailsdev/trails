import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MethodInfo } from "@blazetrails/parity/types";

const output = vi.hoisted(() => ({ dir: "" }));
vi.mock("../../lib/api-compare/config.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api-compare/config.js")>()),
  get OUTPUT_DIR() {
    return output.dir;
  },
}));

import {
  main,
  unpairedWriters,
  type CallSkeleton,
  type UnpairedWriter,
} from "../../lib/api-compare/compare.js";
import { staleReceipts } from "../../lib/api-compare/lint-raise-messages.js";
import { staleArmReceipts, staleByDeclaration } from "../../lib/api-compare/report-arms.js";

const PKG = "activemodel";

function method(name: string, extra: Partial<MethodInfo> = {}): MethodInfo {
  return { name, visibility: "public", params: [], calls: [], skeleton: [], ...extra };
}

function entity(fqn: string, file: string, instanceMethods: MethodInfo[]) {
  return {
    name: fqn.split("::").pop(),
    fqn,
    file,
    superclass: null,
    includes: [],
    extends: [],
    instanceMethods,
    classMethods: [],
  };
}

const VALUE: MethodInfo["params"] = [{ name: "value", kind: "required" }];

function compare(
  rubyMethods: MethodInfo[],
  tsMethods: MethodInfo[],
  sibling?: { ruby: MethodInfo[]; ts?: MethodInfo[] },
  rubySingleton: MethodInfo[] = [],
) {
  const fileModule = rubySingleton.length > 0;
  const write = (name: string, packages: unknown) =>
    fs.writeFileSync(path.join(output.dir, name), JSON.stringify({ packages }));
  write("rails-api.json", {
    [PKG]: {
      classes: {
        "ActiveModel::Naming": {
          ...entity("ActiveModel::Naming", "naming.rb", rubyMethods),
          classMethods: rubySingleton,
        },
        ...(sibling && {
          "ActiveModel::Pool": entity("ActiveModel::Pool", "naming.rb", sibling.ruby),
        }),
      },
      modules: {},
    },
  });
  const tsPlaced = tsMethods.map((m, i) => ({ ...m, file: "naming.ts", line: 3 + i * 5 }));
  const naming = entity("Naming", "naming.ts", tsPlaced);
  write("ts-api.json", {
    [PKG]: {
      classes: {
        ...(!fileModule && { Naming: naming }),
        ...(sibling?.ts && {
          Pool: entity(
            "Pool",
            "naming.ts",
            sibling.ts.map((m, i) => ({ ...m, file: "naming.ts", line: 103 + i * 5 })),
          ),
        }),
      },
      modules: fileModule ? { "naming.ts:Naming": { ...naming, synthesizedFileModule: true } } : {},
      ...(fileModule && { fileFunctions: { "naming.ts": tsPlaced } }),
    },
  });
  main();
  const read = (name: string) =>
    JSON.parse(fs.readFileSync(path.join(output.dir, name), "utf-8")) as {
      mismatches: unknown[];
      suppressed: unknown[];
      staleTags: unknown[];
      skeletons: CallSkeleton[];
      unpairedWriters: UnpairedWriter[];
      uncomparedArmTags: unknown[];
      uncomparedRaiseTags: unknown[];
    };
  return { calls: read("call-mismatches.json"), arms: read("call-skeletons.json") };
}

const REGISTER = method("register", { params: VALUE });
const RUBY = [
  method("owner", { calls: ["register"], skeleton: ["ref:register"] }),
  method("owner=", { params: VALUE, calls: ["register"], skeleton: ["ref:register"] }),
  REGISTER,
];
const GETTER = method("owner", { calls: ["register"], skeleton: ["ref:register"] });
const setter = (extra: Partial<MethodInfo>) =>
  method("owner", { params: VALUE, writer: true, ...extra });

describe("compare.ts --calls over a get/set pair", () => {
  const argv = process.argv;

  beforeEach(() => {
    output.dir = fs.mkdtempSync(path.join(os.tmpdir(), "compare-writer-accessor-"));
    process.argv = ["node", "compare-under-test", "--calls", "--package", PKG];
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    process.argv = argv;
    vi.restoreAllMocks();
    fs.rmSync(output.dir, { recursive: true, force: true });
  });

  it("pairs each half with its own Ruby method", () => {
    const { arms } = compare(RUBY, [
      GETTER,
      setter({ calls: ["register"], skeleton: ["if", "ref:register"] }),
      REGISTER,
    ]);
    const pairs = arms.skeletons.filter((s) => s.tsName === "owner");
    expect(pairs.map((s) => [s.rubyName, s.ts])).toEqual([
      ["owner", ["ref:register"]],
      ["owner=", ["if", "ref:register"]],
    ]);
    expect(arms.unpairedWriters).toEqual([]);
  });

  it("does not let the getter's calls stand in for the setter's", () => {
    const { calls } = compare(RUBY, [GETTER, setter({}), REGISTER]);
    expect(calls.mismatches).toMatchObject([
      {
        rubyName: "owner=",
        tsName: "owner",
        tsWriter: true,
        missing: ["register → register|_register"],
      },
    ]);
  });

  it("reads a set accessor's own receipts", () => {
    const { calls, arms } = compare(RUBY, [
      GETTER,
      setter({
        skeleton: ["if"],
        missingRailsCalls: ["register"],
        missingRailsCallReasons: { register: "PERMANENT" },
        inventedArms: ["if"],
        missingRailsRaises: ["KeyError", "KeyError"],
      }),
      REGISTER,
    ]);
    expect(calls.mismatches).toEqual([]);
    expect(calls.suppressed).toMatchObject([{ tsName: "owner", tsWriter: true, call: "register" }]);
    expect(calls.staleTags).toEqual([]);
    expect(arms.uncomparedArmTags).toEqual([]);
    expect(arms.uncomparedRaiseTags).toEqual([]);
    expect(arms.skeletons.find((s) => s.rubyName === "owner=")).toMatchObject({
      inventedArms: ["if"],
      missingRailsRaises: ["KeyError", "KeyError"],
      receiptSite: "naming.ts:8",
    });
  });

  it("lists a raise receipt on a declaration it compares with nothing", () => {
    const { arms } = compare(RUBY, [
      GETTER,
      setter({}),
      REGISTER,
      method("unported", { missingRailsRaises: ["KeyError"] }),
    ]);
    expect(arms.uncomparedRaiseTags).toMatchObject([{ tsName: "unported", call: "KeyError" }]);
  });

  it("gives a file function's owned and unowned pairs one receipt site", () => {
    const raised = ["throw:KeyError", 'msg:KeyError:["a"]'];
    const { arms } = compare(
      [method("lookup")],
      [method("lookup", { missingRailsRaises: ["KeyError"] })],
      undefined,
      [method("lookup", { skeleton: raised })],
    );
    const rows = arms.skeletons.map((s) => ({ ...s, package: PKG }));
    expect(new Set(rows.map((r) => r.tsOwner ?? ""))).toEqual(new Set(["Naming", ""]));
    expect(rows.map((r) => r.receiptSite)).toEqual(["naming.ts:3", "naming.ts:3"]);
    expect(staleReceipts(rows)).toEqual([]);
    expect(staleReceipts(rows.filter((r) => r.ruby.length === 0))).toEqual([
      "activemodel/naming.ts:3 lookup: KeyError",
    ]);
  });

  it("holds an arm receipt as live where one of its declaration's pairs invents the arm", () => {
    const { arms } = compare(
      [method("lookup", { skeleton: ["if"] })],
      [method("lookup", { skeleton: ["if"], inventedArms: ["if"] })],
      undefined,
      [method("lookup")],
    );
    const rows = arms.skeletons.map((s) => ({ ...s, package: PKG }));
    const stale = (of: typeof rows) =>
      staleByDeclaration(of, (r) => r.inventedArms && staleArmReceipts(r));
    expect(rows.map((r) => r.receiptSite)).toEqual(["naming.ts:3", "naming.ts:3"]);
    expect(rows.map((r) => staleArmReceipts(r).length).sort()).toEqual([0, 1]);
    expect(stale(rows)).toEqual([]);
    expect(stale(rows.filter((r) => r.ruby.length > 0))).toEqual([
      "activemodel/naming.ts:3 lookup: if",
    ]);
    const other = rows.map((r) => (r.ruby.length > 0 ? { ...r, receiptSite: "naming.ts:9" } : r));
    expect(stale(other)).toEqual(["activemodel/naming.ts:9 lookup: if"]);
  });

  it("splices the getter a setter reads into both sides", () => {
    const reader = method("owner", { skeleton: ["if"] });
    const { arms } = compare(
      [reader, method("owner=", { params: VALUE, skeleton: ["ref:owner"] })],
      [reader, setter({ calls: ["owner"], skeleton: ["ref:owner"] })],
    );
    expect(arms.skeletons.find((s) => s.rubyName === "owner=")).toMatchObject({
      tsName: "owner",
      tsWriter: true,
      rubyHelpers: { owner: ["if"] },
      tsHelpers: { owner: ["if"] },
    });
  });

  it("pairs a Ruby writer that only assigns, and leaves an attr_writer out", () => {
    const bare = { params: VALUE, calls: undefined, skeleton: undefined };
    const invented = setter({ skeleton: ["if"], inventedArms: ["if"] });
    const { arms } = compare(
      [method("owner=", { ...bare, bodyDigest: "d" }), method("size=", bare)],
      [invented, { ...invented, name: "size" }],
    );
    expect(arms.skeletons).toMatchObject([{ rubyName: "owner=", ruby: [], inventedArms: ["if"] }]);
  });

  it("reports a stale receipt on the half it is written on", () => {
    const { calls } = compare(RUBY, [
      GETTER,
      setter({
        calls: ["register"],
        skeleton: ["ref:register"],
        missingRailsCalls: ["register"],
      }),
      REGISTER,
    ]);
    expect(calls.staleTags).toMatchObject([{ tsName: "owner", tsWriter: true, call: "register" }]);
  });

  it("resolves a Ruby reader to its own class's getter, not to a sibling class's", () => {
    const { arms } = compare(
      RUBY,
      [GETTER, setter({ calls: ["register"], skeleton: ["ref:register"] }), REGISTER],
      { ruby: [method("owner")], ts: [method("owner", { skeleton: ["if"] })] },
    );
    expect(
      arms.skeletons
        .filter((s) => s.rubyName === "owner")
        .map((s) => [s.rubyOwner, s.tsOwner, s.ts])
        .sort(),
    ).toEqual([
      ["ActiveModel::Naming", "Naming", ["ref:register"]],
      ["ActiveModel::Pool", "Pool", ["if"]],
    ]);
  });

  it("pairs a writer two Ruby classes define with the one the accessor's class names", () => {
    const { arms } = compare(
      RUBY,
      [GETTER, setter({ calls: ["register"], skeleton: ["if", "ref:register"] }), REGISTER],
      { ruby: [method("owner=", { params: VALUE, skeleton: ["try"] })] },
    );
    expect(arms.skeletons.filter((s) => s.rubyName === "owner=")).toMatchObject([
      { rubyOwner: "ActiveModel::Naming", tsOwner: "Naming", ruby: ["ref:register"] },
    ]);
    expect(arms.unpairedWriters).toEqual([]);
  });

  it("names the class whose two bodies leave a writer unpaired", () => {
    const { arms } = compare(
      [REGISTER, method("owner=", { params: VALUE, skeleton: ["try"] })],
      [setter({ skeleton: ["if"] }), setter({ skeleton: ["loop"] }), REGISTER],
    );
    expect(arms.unpairedWriters.map((w) => w.reason)).toEqual([
      "Naming holds 2 bodies for the accessor",
    ]);
  });

  it("names the writer whose accessor has no body to compare", () => {
    const { arms } = compare(RUBY, [
      GETTER,
      { ...setter({}), calls: undefined, skeleton: undefined },
      REGISTER,
    ]);
    expect(arms.unpairedWriters).toMatchObject([
      { package: PKG, rubyName: "owner=", tsName: "owner", reason: "the accessor has no body" },
    ]);
  });
});

describe("unpairedWriters", () => {
  const refusal: UnpairedWriter = {
    rubyFile: "a.rb",
    rubyName: "x=",
    rubyModule: "A",
    tsFile: "a.ts",
    tsName: "x",
    reason: "the accessor has no body",
  };

  it("drops a refusal another owner's pair answers, and repeats", () => {
    const pair = { ...refusal, ruby: [], ts: [] } as CallSkeleton;
    expect(unpairedWriters([refusal], [pair])).toEqual([]);
    expect(unpairedWriters([refusal, { ...refusal, rubyModule: "B" }], [])).toEqual([refusal]);
  });
});
