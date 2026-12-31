import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InlinedFrom, MethodInfo } from "@blazetrails/parity/types";

const output = vi.hoisted(() => ({ dir: "" }));
vi.mock("../../lib/api-compare/config.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api-compare/config.js")>()),
  get OUTPUT_DIR() {
    return output.dir;
  },
}));

import { main } from "../../lib/api-compare/compare.js";
import { inlinedFromTags } from "../../lib/api-compare/extract-ts-api.js";
import * as ts from "typescript-5";
import { SOURCES } from "../../../../vendor/sources.js";
import { activeVersion } from "../../lib/vendored-sources.js";

const RAILS = `rails/${activeVersion(SOURCES.find((s) => s.name === "rails")!)}`;

const PKG = "activemodel";
const API_RB = `${RAILS}/activemodel/lib/active_model/api.rb`;
const NAMING_FILE = "activemodel/lib/active_model/naming.rb";
const NAMING_RB = `${RAILS}/${NAMING_FILE}`;

function method(name: string, calls: string[], extra: Partial<MethodInfo> = {}): MethodInfo {
  return {
    name,
    visibility: "public",
    params: [],
    calls,
    callArgs: calls.map((call) => ({ name: call, args: [], flags: [] })),
    ...extra,
  };
}

const PARAMS: MethodInfo["params"] = [{ name: "attributes", kind: "required" }];

function entity(fqn: string, file: string, instanceMethods: MethodInfo[], includes: string[] = []) {
  const name = fqn.split("::").pop();
  return {
    name,
    fqn,
    file,
    superclass: null,
    includes,
    extends: [],
    instanceMethods,
    classMethods: [],
  };
}

const tag = (overrides: Partial<InlinedFrom> = {}): InlinedFrom => ({
  module: "ActiveModel::API",
  hook: "initialize",
  source: "rails",
  version: "v8.1.4.1",
  file: "activemodel/lib/active_model/api.rb",
  firstLine: 80,
  lastLine: 84,
  ...overrides,
});

function compare({
  tsCalls = ["buildReflection", "assignAttributes", "super"],
  inlinedFrom = [tag()],
  rubyInitialize = true,
  sameFileModule = false,
  rubyClass = true,
  moduleFile = "api.rb",
  rubyNew = false,
  classMethodsNew = false,
  namingInitialize = false,
}: {
  tsCalls?: string[];
  inlinedFrom?: InlinedFrom[];
  rubyInitialize?: boolean;
  sameFileModule?: boolean;
  rubyClass?: boolean;
  moduleFile?: string;
  rubyNew?: boolean;
  classMethodsNew?: boolean;
  namingInitialize?: boolean;
} = {}): { calls: string[]; args: string[] } {
  const write = (name: string, packages: unknown) =>
    fs.writeFileSync(path.join(output.dir, name), JSON.stringify({ packages }));
  const helpers = (names: string[]) => names.map((name) => method(name, [], { params: PARAMS }));
  const cited = (line: number, endLine: number, vendorFile = API_RB) => ({
    vendorFile,
    line,
    endLine,
  });
  const local = entity("ActiveModel::Thing::Local", "thing.rb", [
    method("initialize", ["super"], cited(1, 2)),
  ]);
  const thing = {
    "ActiveModel::Thing": {
      ...entity(
        "ActiveModel::Thing",
        "thing.rb",
        [
          method(rubyInitialize ? "initialize" : "reflect", ["build_reflection", "super"]),
          ...helpers(["assign_attributes", "build_reflection", "lookup_reflection"]),
        ],
        rubyInitialize
          ? [
              "ActiveModel::API",
              ...(sameFileModule ? ["Local"] : []),
              ...(classMethodsNew ? ["ActiveModel::Naming"] : []),
            ]
          : [],
      ),
      classMethods: rubyNew ? [method("new", ["lookup_reflection", "super"])] : [],
    },
  };
  write("rails-api.json", {
    [PKG]: {
      classes: rubyClass ? thing : {},
      modules: {
        ...(rubyClass ? {} : thing),
        "ActiveModel::API": entity("ActiveModel::API", moduleFile, [
          method("initialize", ["assign_attributes", "super"], cited(80, 84)),
        ]),
        ...(sameFileModule ? { "ActiveModel::Thing::Local": local } : {}),
        ...(classMethodsNew
          ? {
              "ActiveModel::Naming": entity(
                "ActiveModel::Naming",
                "naming.rb",
                namingInitialize ? [method("initialize", ["super"], cited(5, 7, NAMING_RB))] : [],
              ),
              "ActiveModel::Naming::ClassMethods": entity(
                "ActiveModel::Naming::ClassMethods",
                "naming.rb",
                [method("new", ["lookup_reflection", "super"], cited(13, 15, NAMING_RB))],
              ),
            }
          : {}),
      },
    },
  });
  const tsMethods = [
    ...(rubyInitialize ? [] : [method("reflect", tsCalls)]),
    method("constructor", tsCalls, { inlinedFrom }),
    ...helpers(["assignAttributes", "buildReflection", "lookupReflection"]),
  ].map((m, index) => ({ ...m, file: "thing.ts", line: 3 + index * 5 }));
  write("ts-api.json", {
    [PKG]: { classes: { Thing: entity("Thing", "thing.ts", tsMethods) }, modules: {} },
  });
  main();
  const rows = (name: string): string[] =>
    JSON.stringify(JSON.parse(fs.readFileSync(path.join(output.dir, name), "utf-8")), null, 1)
      .split("\n")
      .filter((line) => line.includes("thing.ts") || line.includes("→"));
  return { calls: rows("call-mismatches.json"), args: rows("call-arg-mismatches.json") };
}

/**
 * The module's own row of the comparison, with the module in a file no
 * `SCOPED_SKIP_GROUPS` entry names (`api.rb` is one of the three).
 */
function moduleRow(fixture: Parameters<typeof compare>[0] = {}) {
  compare({ ...fixture, moduleFile: "validations.rb" });
  const report = JSON.parse(fs.readFileSync(path.join(output.dir, "api-comparison.json"), "utf-8"));
  return report.results[0].files.find(
    (file: { rubyFile: string }) => file.rubyFile === "validations.rb",
  );
}

describe("compare.ts --calls over a constructor carrying @inlinedFrom", () => {
  const argv = process.argv;

  beforeEach(() => {
    output.dir = fs.mkdtempSync(path.join(os.tmpdir(), "compare-inlined-"));
    process.argv = ["node", "compare-under-test", "--calls", "--package", PKG];
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    process.argv = argv;
    vi.restoreAllMocks();
    fs.rmSync(output.dir, { recursive: true, force: true });
  });

  it("flags a call only the tagged module body makes when the constructor omits it", () => {
    const { calls } = compare({ tsCalls: ["buildReflection", "super"] });
    expect(calls.join("\n")).toContain("assign_attributes → assignAttributes");
    expect(calls.join("\n")).not.toContain("build_reflection");
  });

  it("flags nothing when the constructor makes the union's calls", () => {
    expect(compare()).toEqual({ calls: [], args: [] });
  });

  it("compares a constructor whose own and same-file module initialize share a file", () => {
    const { calls } = compare({ sameFileModule: true, tsCalls: ["buildReflection", "super"] });
    expect(calls.join("\n")).toContain("assign_attributes → assignAttributes");
    expect(compare({ sameFileModule: true })).toEqual({ calls: [], args: [] });
  });

  it("compares a class with no Rails initialize of its own against the tagged chain alone", () => {
    const { calls } = compare({ rubyInitialize: false, tsCalls: ["buildReflection", "super"] });
    expect(calls.join("\n")).toContain("assign_attributes → assignAttributes");
    expect(compare({ rubyInitialize: false })).toEqual({ calls: [], args: [] });
  });

  it("scores the module's initialize as matched through the tag, with nothing to relocate", () => {
    expect(moduleRow()).toMatchObject({ matched: 1, missing: 0, moves: [] });
  });

  it("still reports an untagged includer's constructor as a method to relocate", () => {
    expect(moduleRow({ inlinedFrom: [] })).toMatchObject({
      matched: 1,
      moves: [{ rubyName: "initialize", actualFile: "thing.ts" }],
    });
  });

  const naming = tag({
    module: "ActiveModel::Naming::ClassMethods",
    hook: "new",
    file: NAMING_FILE,
    firstLine: 13,
  });
  const namingRow = (inlinedFrom: InlinedFrom[], namingInitialize = false) => {
    compare({ classMethodsNew: true, inlinedFrom, namingInitialize });
    const report = JSON.parse(
      fs.readFileSync(path.join(output.dir, "api-comparison.json"), "utf-8"),
    );
    return report.results[0].files.find(
      (file: { rubyFile: string }) => file.rubyFile === "naming.rb",
    );
  };

  it("scores a ClassMethods#new as matched through its tag, with nothing to relocate", () => {
    expect(namingRow([tag(), { ...naming, lastLine: 15 }])).toMatchObject({
      matched: 1,
      missing: 0,
      moves: [],
    });
  });

  it("still reports an untagged ClassMethods#new on the includer's constructor as one to relocate", () => {
    expect(namingRow([tag()])).toMatchObject({
      matched: 1,
      moves: [{ rubyName: "new", actualFile: "thing.ts" }],
    });
  });

  const namingInitialize = tag({
    module: "ActiveModel::Naming",
    file: NAMING_FILE,
    firstLine: 5,
    lastLine: 7,
  });

  it("keeps a ClassMethods#new row beside the module's own initialize, matched through its tag", () => {
    expect(namingRow([tag(), namingInitialize, { ...naming, lastLine: 15 }], true)).toMatchObject({
      matched: 2,
      missing: 0,
      moves: [],
    });
  });

  it("keeps an untagged ClassMethods#new row beside the module's own initialize as one to relocate", () => {
    expect(namingRow([tag(), namingInitialize], true)).toMatchObject({
      matched: 2,
      moves: [{ rubyName: "new", actualFile: "thing.ts" }],
    });
  });

  it("compares the constructor against the class's own self.new, then initialize", () => {
    const { calls } = compare({ rubyNew: true });
    expect(calls.join("\n")).toContain("lookup_reflection → lookupReflection");
    expect(
      compare({
        rubyNew: true,
        tsCalls: ["lookupReflection", "buildReflection", "assignAttributes", "super"],
      }),
    ).toEqual({ calls: [], args: [] });
  });

  const local = tag({ module: "ActiveModel::Thing::Local", firstLine: 1, lastLine: 2 });
  it.each([
    ["a stale citation", "citation is stale", { inlinedFrom: [tag({ firstLine: 81 })] }],
    ["a same-file tag", "is redundant", { inlinedFrom: [local], sameFileModule: true }],
    [
      "an unpaired constructor",
      "was never compared, no Rails `initialize` paired",
      {
        rubyInitialize: false,
        rubyClass: false,
      },
    ],
  ])("throws its own message on %s", (_what, message, fixture) => {
    expect(() => compare(fixture)).toThrow(
      new RegExp(`^@inlinedFrom ${message}: activemodel/thing\\.ts Thing#constructor`),
    );
  });

  it("completes on a tag whose Rails body the manifest lacks, for the inlined-from gate to report", () => {
    expect(() => compare({ inlinedFrom: [tag({ module: "A::Missing" })] })).not.toThrow();
    const deleted = { inlinedFrom: [tag({ module: "A::Missing" })] };
    expect(() => compare({ ...deleted, rubyInitialize: false, rubyClass: false })).not.toThrow();
  });

  const unpaired = { rubyInitialize: false, rubyClass: false };
  it("pairs a guarded tag with the module's initialize where no Rails include records it", () => {
    const guarded = { ...unpaired, inlinedFrom: [tag({ guarded: true })] };
    expect(compare(guarded)).toEqual({ calls: [], args: [] });
    const { calls } = compare({ ...guarded, tsCalls: ["buildReflection", "super"] });
    expect(calls.join("\n")).toContain("assign_attributes → assignAttributes");
  });

  it("scores a guarded tag's module initialize as matched in the module's file", () => {
    expect(moduleRow({ ...unpaired, inlinedFrom: [tag({ guarded: true })] })).toMatchObject({
      matched: 1,
      missing: 0,
      moves: [],
    });
  });

  it("still throws on an unpaired constructor beside a tag whose Rails body is gone", () => {
    expect(() =>
      compare({ ...unpaired, inlinedFrom: [tag({ module: "A::Missing" }), tag()] }),
    ).toThrow(/^@inlinedFrom was never compared, no Rails `initialize` paired/);
  });

  it("still throws on an unpaired constructor whose tags are not all guarded", () => {
    const naming = tag({
      module: "ActiveModel::Naming",
      file: NAMING_FILE,
      firstLine: 5,
      lastLine: 7,
    });
    expect(() =>
      compare({
        ...unpaired,
        classMethodsNew: true,
        namingInitialize: true,
        inlinedFrom: [tag({ guarded: true }), naming],
      }),
    ).toThrow(/^@inlinedFrom was never compared, no Rails `initialize` paired/);
  });
});

describe("compare.ts --calls over a module's includer that no Rails class is", () => {
  const argv = process.argv;
  const STEPS_FILE = "activemodel/lib/active_model/steps.rb";
  const steps = tag({ module: "Steps", file: STEPS_FILE, firstLine: 2, lastLine: 5 });

  beforeEach(() => {
    output.dir = fs.mkdtempSync(path.join(os.tmpdir(), "compare-includer-"));
    process.argv = ["node", "compare-under-test", "--calls", "--package", PKG];
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    process.argv = argv;
    vi.restoreAllMocks();
    fs.rmSync(output.dir, { recursive: true, force: true });
  });

  const span = (firstLine: number, endLine: number): Partial<MethodInfo> => ({
    vendorFile: `${RAILS}/${STEPS_FILE}`,
    line: firstLine,
    endLine,
  });
  const BESIDE = {
    Late: entity("Late", "steps.rb", [
      method("initialize", ["announce_step", "super"], span(8, 10)),
    ]),
    "Steps::ClassMethods": entity("Steps::ClassMethods", "steps.rb", [
      method("new", ["announce_step", "super"], span(12, 14)),
    ]),
  };

  function stepped({
    calls = ["resetStep", "super"],
    assignedIvars = ["_step"],
    hookIncludes = ["Steps"],
    ownInitialize = false,
    nestedError = false,
    beside = [],
  }: {
    calls?: string[] | null;
    assignedIvars?: string[];
    hookIncludes?: string[];
    ownInitialize?: boolean;
    nestedError?: boolean;
    beside?: InlinedFrom[];
  } = {}) {
    const write = (name: string, packages: unknown) =>
      fs.writeFileSync(path.join(output.dir, name), JSON.stringify({ packages }));
    const own = method("initialize", ["announce_step", "super"], {
      vendorFile: `${RAILS}/activemodel/lib/active_model/stepped_task.rb`,
      line: 3,
      endLine: 5,
    });
    write("rails-api.json", {
      [PKG]: {
        classes: nestedError
          ? {
              "SteppedTask::Error": {
                ...entity("SteppedTask::Error", "stepped_task.rb", []),
                superclass: "StandardError",
              },
            }
          : {},
        modules: {
          Steps: entity("Steps", "steps.rb", [
            method("initialize", ["reset_step", "super"], {
              vendorFile: `${RAILS}/${STEPS_FILE}`,
              line: 2,
              endLine: 5,
              assignedIvars: ["step"],
            }),
            method("reset_step", [], { params: PARAMS }),
          ]),
          ...(beside.length > 0 ? BESIDE : {}),
          SteppedTask: {
            ...entity("SteppedTask", "stepped_task.rb", [
              ...(ownInitialize ? [own] : []),
              method("announce_step", [], { params: PARAMS }),
            ]),
            includedHookMixins: [{ kind: "include", names: hookIncludes }],
          },
        },
      },
    });
    const at = (file: string, methods: MethodInfo[]) =>
      methods.map((m, index) => ({ ...m, file, line: 3 + index * 5 }));
    write("ts-api.json", {
      [PKG]: {
        classes: {
          "stepped-task.ts:Base": entity(
            "Base",
            "stepped-task.ts",
            at("stepped-task.ts", [
              method("constructor", calls ?? [], {
                inlinedFrom: [...beside, steps],
                assignedIvars,
                ...(calls === null ? { calls: undefined, callArgs: undefined } : {}),
              }),
            ]),
          ),
        },
        modules: {
          "stepped-task.ts:SteppedTask": entity(
            "SteppedTask",
            "stepped-task.ts",
            at("stepped-task.ts", [method("announceStep", [], { params: PARAMS })]),
          ),
          "steps.ts:Steps": entity(
            "Steps",
            "steps.ts",
            at("steps.ts", [method("resetStep", [], { params: PARAMS })]),
          ),
        },
      },
    });
    main();
    const read = (name: string) =>
      JSON.parse(fs.readFileSync(path.join(output.dir, name), "utf-8"));
    const file = (rubyFile: string) =>
      read("api-comparison.json").results[0].files.find(
        (row: { rubyFile: string }) => row.rubyFile === rubyFile,
      );
    return {
      missing: read("call-mismatches.json").mismatches.flatMap(
        (row: { missing: string[] }) => row.missing,
      ),
      pairs: read("inlined-from-pairs.json"),
      steps: file("steps.rb"),
    };
  }

  it("credits the module's initialize and pairs the constructor with the including module", () => {
    const { missing, pairs, steps: row } = stepped();
    expect(missing).toEqual([]);
    expect(row).toMatchObject({ matched: 2, missing: 0, moves: [] });
    expect(JSON.stringify(pairs)).toContain(
      '"tsFile":"stepped-task.ts","owner":"Base","rubyModule":"SteppedTask"',
    );
  });

  it("reports a field the module's initialize assigns and the constructor does not", () => {
    expect(stepped({ assignedIvars: [] }).missing).toEqual(["@step → _step"]);
  });

  it("compares a constructor that was left empty", () => {
    expect(stepped({ calls: null, assignedIvars: [] }).missing).toEqual([
      "reset_step → resetStep|_resetStep",
      "@step → _step",
    ]);
  });

  it("reports a call the module's initialize makes and the constructor does not", () => {
    expect(stepped({ calls: ["super"] }).missing).toEqual(["reset_step → resetStep|_resetStep"]);
  });

  it("compares the including module's own initialize in the same chain", () => {
    expect(stepped({ ownInitialize: true }).missing).toEqual([
      "announce_step → announceStep|_announceStep",
    ]);
  });

  it.each([
    ["a guarded tag", { module: "Late", firstLine: 8, lastLine: 10, guarded: true as const }],
    ["a new tag", { module: "Steps::ClassMethods", hook: "new", firstLine: 12, lastLine: 14 }],
  ])("pairs the constructor past %s beside the initialize tag", (_kind, extra) => {
    const { pairs, missing } = stepped({
      beside: [tag({ file: STEPS_FILE, ...extra })],
      assignedIvars: [],
    });
    expect(pairs.pairs ?? pairs).toEqual([
      expect.objectContaining({ owner: "Base", rubyModule: "SteppedTask" }),
    ]);
    expect(missing).toEqual(["announce_step → announceStep|_announceStep", "@step → _step"]);
  });

  it("pairs the constructor with the module and not with a class nested in it", () => {
    const { pairs, steps: row, missing } = stepped({ nestedError: true, assignedIvars: [] });
    expect(row).toMatchObject({ matched: 2, missing: 0 });
    expect(pairs.pairs ?? pairs).toEqual([
      expect.objectContaining({ owner: "Base", rubyModule: "SteppedTask" }),
    ]);
    expect(missing).toEqual(["@step → _step"]);
    expect(() => stepped({ nestedError: true, hookIncludes: ["Ladders"] })).toThrow(
      /^@inlinedFrom was never compared/,
    );
  });

  it("throws on a tag whose module the including module does not include", () => {
    expect(() => stepped({ hookIncludes: ["Ladders"] })).toThrow(
      /^@inlinedFrom was never compared, no Rails `initialize` paired: activemodel\/stepped-task.ts Base#constructor/,
    );
  });
});

describe("inlinedFromTags on a constructor", () => {
  const ctorOf = (body: string, head = "") => {
    const file = ts.createSourceFile(
      "packages/activemodel/lib/t.ts",
      `${head}\nclass T {\n  /** @inlinedFrom ActiveModel::Attributes#initialize ${RAILS}/activemodel/lib/active_model/attributes.rb:106-109 */\n  constructor() {\n${body}\n  }\n}`,
      ts.ScriptTarget.Latest,
      true,
    );
    const klass = file.statements.find(ts.isClassDeclaration)!;
    return klass.members[0];
  };

  it("marks the tag guarded when an isModuleIncluded(new.target, Mod) guard tests its module", () => {
    expect(
      inlinedFromTags(ctorOf("if (isModuleIncluded(new.target, Attributes)) {}"))?.[0].guarded,
    ).toBe(true);
  });

  it("follows a same-file predicate over new.target to the module it tests", () => {
    const head =
      'import { Attributes } from "./attributes.js";\n' +
      "function _includesAttributes(klass) { return isModuleIncluded(klass, Attributes); }";
    const body = "const klass = new.target;\nif (_includesAttributes(klass)) {}";
    expect(inlinedFromTags(ctorOf(body, head))?.[0].guarded).toBe(true);
  });

  it("matches the guard's namespace and import package, not its last name alone", () => {
    expect(
      inlinedFromTags(ctorOf("if (isModuleIncluded(new.target, ActiveRecord.Attributes)) {}"))?.[0]
        .guarded,
    ).toBeUndefined();
    const head = 'import { Attributes } from "@blazetrails/activerecord";';
    expect(
      inlinedFromTags(ctorOf("if (isModuleIncluded(new.target, Attributes)) {}", head))?.[0]
        .guarded,
    ).toBeUndefined();
  });

  it("reads a namespace seat through a cast, whatever package the namespace comes from", () => {
    const head = 'import { ActiveModel } from "@blazetrails/activerecord";';
    expect(
      inlinedFromTags(
        ctorOf("if (isModuleIncluded(new.target, ActiveModel.Attributes as never)) {}", head),
      )?.[0].guarded,
    ).toBe(true);
  });

  it("reads a namespace seat off TopLevel through its optional chain", () => {
    expect(
      inlinedFromTags(
        ctorOf("if (isModuleIncluded(new.target, TopLevel.ActiveModel?.Attributes as never)) {}"),
      )?.[0].guarded,
    ).toBe(true);
  });

  it("leaves an unguarded segment, or one guarded on another module, unmarked", () => {
    expect(inlinedFromTags(ctorOf(""))?.[0].guarded).toBeUndefined();
    expect(
      inlinedFromTags(ctorOf("if (isModuleIncluded(new.target, API)) {}"))?.[0].guarded,
    ).toBeUndefined();
    expect(
      inlinedFromTags(ctorOf("if (isModuleIncluded(this, Attributes)) {}"))?.[0].guarded,
    ).toBeUndefined();
  });
});

describe("compare.ts --calls over a method carrying @inlinedFrom", () => {
  const argv = process.argv;
  const HELPER_RB = `${RAILS}/activemodel/lib/active_model/helper.rb`;
  const helperTag = (overrides: Partial<InlinedFrom> = {}): InlinedFrom =>
    tag({
      module: "ActiveModel::Helper",
      hook: "render",
      file: HELPER_RB.slice(`${RAILS}/`.length),
      firstLine: 3,
      lastLine: 5,
      ...overrides,
    });

  beforeEach(() => {
    output.dir = fs.mkdtempSync(path.join(os.tmpdir(), "compare-inlined-method-"));
    process.argv = ["node", "compare-under-test", "--calls", "--package", PKG];
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    process.argv = argv;
    vi.restoreAllMocks();
    fs.rmSync(output.dir, { recursive: true, force: true });
  });

  function compareMethod({
    tsCalls = ["buildReflection", "assignAttributes"],
    inlinedFrom = [helperTag()],
    ownRender = true,
  }: { tsCalls?: string[]; inlinedFrom?: InlinedFrom[]; ownRender?: boolean } = {}) {
    const write = (name: string, packages: unknown) =>
      fs.writeFileSync(path.join(output.dir, name), JSON.stringify({ packages }));
    const helpers = (names: string[]) => names.map((name) => method(name, [], { params: PARAMS }));
    write("rails-api.json", {
      [PKG]: {
        classes: {
          "ActiveModel::Thing": entity(
            "ActiveModel::Thing",
            "thing.rb",
            [
              ...(ownRender ? [method("render", ["build_reflection", "super"])] : []),
              ...helpers(["assign_attributes", "build_reflection"]),
            ],
            ["ActiveModel::Helper"],
          ),
        },
        modules: {
          "ActiveModel::Helper": entity("ActiveModel::Helper", "helper.rb", [
            method("render", ["assign_attributes", "super"], {
              vendorFile: HELPER_RB,
              line: 3,
              endLine: 5,
            }),
          ]),
        },
      },
    });
    const tsMethods = [
      method("render", tsCalls, { inlinedFrom }),
      ...helpers(["assignAttributes", "buildReflection"]),
    ].map((m, index) => ({ ...m, file: "thing.ts", line: 3 + index * 5 }));
    write("ts-api.json", {
      [PKG]: { classes: { Thing: entity("Thing", "thing.ts", tsMethods) }, modules: {} },
    });
    main();
    const read = (name: string) =>
      JSON.parse(fs.readFileSync(path.join(output.dir, name), "utf-8"));
    const calls = JSON.stringify(read("call-mismatches.json"), null, 1)
      .split("\n")
      .filter((line) => line.includes("→"));
    const helperRow = read("api-comparison.json").results[0].files.find(
      (file: { rubyFile: string }) => file.rubyFile === "helper.rb",
    );
    return { calls, helperRow };
  }

  it("flags a call only the tagged module method makes when the includer's method omits it", () => {
    const { calls } = compareMethod({ tsCalls: ["buildReflection"] });
    expect(calls.join("\n")).toContain("assign_attributes → assignAttributes");
    expect(compareMethod().calls).toEqual([]);
  });

  it("compares an includer with no def of its own against the tagged bodies alone", () => {
    const { calls } = compareMethod({ ownRender: false, tsCalls: [] });
    expect(calls.join("\n")).toContain("assign_attributes → assignAttributes");
    expect(compareMethod({ ownRender: false, tsCalls: ["assignAttributes"] }).calls).toEqual([]);
  });

  it("scores the module method as matched through the tag", () => {
    expect(compareMethod({ ownRender: false }).helperRow).toMatchObject({ matched: 1, missing: 0 });
  });

  it("throws on a stale citation", () => {
    expect(() => compareMethod({ inlinedFrom: [helperTag({ firstLine: 4 })] })).toThrow(
      /^@inlinedFrom citation is stale/,
    );
  });
});
