import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import * as path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { main as parityApi } from "../../../lib/api-compare/orchestrate.js";
import { loadParityConfig } from "../../../lib/config.js";
import { compileConventions, rubyFileToTs } from "../../../lib/conventions.js";
import { FactIndex } from "../../../lib/engine/index/fact-index.js";
import {
  type ClassFact,
  type Fact,
  type FileRef,
  type Finding,
  type MemberFact,
  classId,
  findingId,
  memberId,
} from "../../../lib/engine/index/facts.js";
import { indexFromManifests, readIndex } from "../../../lib/engine/index/from-manifests.js";
import type { TestManifest } from "@blazetrails/app-parity/test-compare/types";
import type { ApiManifest, MethodInfo } from "../../../lib/types.js";

const FIXTURE = path.join(import.meta.dirname, "../../fixtures/parity-config");

describe("FactIndex built by hand", () => {
  const ts = { side: "ts", package: "gem", file: "host.ts" } as const;
  const ruby = { side: "ruby", package: "gem", file: "host.rb" } as const;
  const klass = (at: FileRef, name: string, rest: Partial<ClassFact>): ClassFact => ({
    kind: "class",
    ...at,
    line: 1,
    id: classId(at, name),
    name,
    declaration: "class",
    rubyPath: null,
    reExportedFrom: null,
    superclass: null,
    superclassFile: null,
    includes: [],
    prepends: [],
    extends: [],
    ivars: [],
    classIvars: [],
    ...rest,
  });
  const host = klass(ts, "Host", { superclass: "Base", includes: ["Mixin"], extends: ["Mixin"] });
  const mixin = klass({ ...ts, file: "mixin.ts" }, "Mixin", { declaration: "module" });
  const rubyHost = klass(ruby, "Gem::Host", { name: "Host", rubyPath: "Gem::Host" });
  const save: MemberFact = {
    kind: "member",
    ...ts,
    line: 4,
    id: memberId(ts, "Host", "save", false),
    owner: host.id,
    hostFile: "host.ts",
    name: "save",
    memberKind: "method",
    static: false,
    visibility: "public",
    params: [{ name: "options", kind: "optional" }],
    admitsBoolean: null,
    endLine: 9,
  };
  const version: MemberFact = { ...save, id: memberId(ts, null, "VERSION", false), owner: null };
  const body = { ...ts, line: 4, member: save.id };
  const receipted = { ...ts, line: 3, tag: "noRailsEquivalent", subject: save.id } as const;
  const tested = { ...ts, file: "host.test.ts", line: 2, ancestors: ["Host"], gate: null };
  const facts: Fact[] = [
    host,
    mixin,
    rubyHost,
    save,
    { ...version, name: "VERSION", memberKind: "constant" },
    { kind: "call", ...body, name: "validate" },
    { kind: "callArgs", ...body, name: "validate", args: ["id:options"], flags: [], recv: null },
    { kind: "arm", ...body, position: 0, token: "if" },
    { kind: "tag", ...receipted, value: "PERMANENT" },
    {
      kind: "tag",
      ...ts,
      file: "mixin.ts",
      line: 1,
      tag: "internal",
      subject: mixin.id,
      value: null,
    },
    { kind: "receipt", ...receipted, token: "PERMANENT", story: null },
    {
      kind: "test",
      ...tested,
      name: "saves",
      pending: false,
      assertionCount: 1,
      assertionKinds: [],
    },
  ];
  const index = new FactIndex(facts, [{ package: "gem", rubyFile: "host.rb", tsFile: "host.ts" }]);

  it("answers the members and classes of a file", () => {
    expect(index.members(ts).map((m) => m.name)).toEqual(["save", "VERSION"]);
    expect(index.members(ruby)).toEqual([]);
    expect(index.classes(ts)).toEqual([host]);
    expect(index.membersOf(host)).toEqual([save]);
    expect(index.member(save.id)).toBe(save);
    expect(index.packages()).toEqual(["gem"]);
  });

  it("answers the calls, call arguments and arms of a member", () => {
    expect(index.callsOf(save).map((c) => c.name)).toEqual(["validate"]);
    expect(index.callArgsOf(save).map((c) => c.args)).toEqual([["id:options"]]);
    expect(index.armsOf(save).map((a) => a.token)).toEqual(["if"]);
  });

  it("answers the tags, receipts and tests in a package or a file", () => {
    expect(index.tagsIn("ts", "gem").map((t) => t.tag)).toEqual(["noRailsEquivalent", "internal"]);
    expect(index.tagsIn("ts", "gem", "mixin.ts").map((t) => t.subject)).toEqual([mixin.id]);
    expect(index.tagsIn("ruby", "gem")).toEqual([]);
    expect(index.receiptsIn("ts", "gem", "host.ts").map((r) => r.token)).toEqual(["PERMANENT"]);
    expect(index.testsIn("ts", "gem").map((t) => t.name)).toEqual(["saves"]);
  });

  it("pairs a TS file with its Ruby file in both directions", () => {
    expect(index.pair(ts)).toEqual([ruby]);
    expect(index.pair(ruby)).toEqual([ts]);
    expect(index.pair({ ...ts, file: "mixin.ts" })).toEqual([]);
  });

  it("answers the include graph", () => {
    expect(index.includeGraph("ts", "gem").map((e) => [e.from.name, e.kind, e.to])).toEqual([
      ["Host", "superclass", "Base"],
      ["Host", "include", "Mixin"],
      ["Host", "extend", "Mixin"],
    ]);
    expect(index.includers(mixin).map((e) => e.kind)).toEqual(["include", "extend"]);
    expect(index.includers(host)).toEqual([]);
  });

  it("follows an edge only to a name that resolves to one declaration", () => {
    const pg = klass({ ...ts, file: "pg/statements.ts" }, "Statements", { declaration: "module" });
    const my = klass({ ...ts, file: "my/statements.ts" }, "Statements", { declaration: "module" });
    const barrel = klass({ ...ts, file: "index.ts" }, "Mixin", {
      reExportedFrom: "mixin.ts:Mixin",
    });
    const adapter = klass(ts, "Adapter", { includes: ["Statements", "Mixin"] });
    const ambiguous = new FactIndex([pg, my, mixin, barrel, adapter]);

    expect(ambiguous.includers(pg)).toEqual([]);
    expect(ambiguous.includers(my)).toEqual([]);
    expect(ambiguous.includers(mixin).map((e) => e.from)).toEqual([adapter]);

    const alias = klass({ ...ts, file: "index.ts" }, "Concern", {
      reExportedFrom: "mixin.ts:Mixin",
    });
    const user = klass(ts, "User", { includes: ["Concern"] });
    expect(new FactIndex([mixin, alias, user]).includers(mixin).map((e) => e.to)).toEqual([
      "Concern",
    ]);
  });

  it("builds a finding id from gate, package, file, subject and kind", () => {
    const finding = {
      gate: "api:params",
      package: "gem",
      file: "host.ts",
      subject: "Host#a|b",
      kind: "renamed",
    };
    expect(findingId(finding)).toBe("api:params|gem|host.ts|Host#a\\|b|renamed");
    const reported: Finding = { ...finding, line: 4, message: "x" };
    expect(findingId(reported)).toBe(findingId(finding));
  });

  it("is imported by nothing outside lib/engine", async () => {
    const lib = path.join(import.meta.dirname, "../../../lib");
    const importers: string[] = [];
    for (const entry of await readdir(lib, { recursive: true })) {
      if (entry.startsWith("engine") || !/\.(ts|mjs)$/.test(entry)) continue;
      const source = await readFile(path.join(lib, entry), "utf-8");
      if (/from "[^"]*\/engine\//.test(source)) importers.push(entry);
    }
    expect(importers).toEqual([]);
  });
});

describe("indexFromManifests", () => {
  const method = (name: string, rest: Partial<MethodInfo>): MethodInfo => ({
    name,
    visibility: "public",
    params: [],
    file: "base.ts",
    ...rest,
  });
  const manifest = (source: ApiManifest["source"], methods: MethodInfo[]): ApiManifest => ({
    source,
    generatedAt: "",
    packages: {
      gem: {
        classes: {
          "base.ts:Base": {
            name: "Base",
            file: "base.ts",
            includes: [],
            extends: [],
            instanceMethods: methods,
            classMethods: [],
          },
        },
        modules: {},
      },
    },
  });
  const tests: TestManifest = {
    source: "ruby",
    generatedAt: "",
    packages: {
      gem: {
        totalTests: 1,
        files: [
          {
            file: "base_test.rb",
            className: "BaseTest",
            testCount: 1,
            testCases: [
              {
                path: "",
                description: "saves",
                ancestors: ["BaseTest"],
                file: "base_test.rb",
                line: 3,
                style: "test",
                assertions: [],
                assertionCount: 2,
              },
            ],
          },
        ],
      },
    },
  };
  const index = indexFromManifests(
    {
      ts: manifest("typescript", [
        method("hidden", { visibility: "private", internal: true, line: 2 }),
        method("tagged", { internal: true, line: 3 }),
        method("mixedIn", { declaredIn: "concern.ts", line: 9 }),
        method("receipted", { noRailsEquivalent: "CONVERGEABLE base-receipt", line: 4 }),
        method("armed", { inventedArms: ["fork"], perf: true, line: 5 }),
      ]),
      ruby: manifest("ruby", [
        method("save", { visibility: "private", internal: true, file: "base.rb" }),
      ]),
      rubyTests: tests,
      tsTests: {
        ...tests,
        source: "typescript",
        packages: {
          gem: {
            ...tests.packages.gem,
            files: tests.packages.gem.files.map((f) => ({
              ...f,
              testCases: f.testCases.map((tc) => ({
                ...tc,
                file: "packages/gem/test/base.test.ts",
              })),
            })),
          },
        },
      },
    },
    (file) => file.replace(/\.rb$/, ".ts"),
    (pkg) => `packages/${pkg}/test/`,
  );
  const ts = { side: "ts", package: "gem" } as const;
  const id = (name: string) => memberId({ ...ts, file: "base.ts" }, "Base", name, false);

  it("records @internal only where the manifest's flag is the tag", () => {
    expect(
      index
        .tagsIn("ts", "gem")
        .filter((t) => t.tag === "internal")
        .map((t) => t.subject),
    ).toEqual([id("tagged")]);
    expect(index.tagsIn("ruby", "gem")).toEqual([]);
  });

  it("files a mixed-in member under its declaring file and its host's surface", () => {
    const mixedIn = index.member(id("mixedIn"))!;
    expect([mixedIn.file, mixedIn.hostFile]).toEqual(["concern.ts", "base.ts"]);
    expect(index.members({ ...ts, file: "base.ts" }).map((m) => m.name)).not.toContain("mixedIn");
    expect(index.members({ ...ts, file: "concern.ts" })).toEqual([mixedIn]);
  });

  it("reads a receipt only from a tag whose reason the manifest keeps", () => {
    expect(index.receiptsIn("ts", "gem").map((r) => [r.tag, r.token, r.story])).toEqual([
      ["noRailsEquivalent", "CONVERGEABLE", "base-receipt"],
    ]);
    expect(index.tagsIn("ts", "gem", "base.ts").map((t) => t.tag)).toEqual(
      expect.arrayContaining(["inventedArm", "perf"]),
    );
  });

  it("indexes the test manifests", () => {
    expect(
      index.testsIn("ruby", "gem", "base_test.rb").map((t) => [t.name, t.line, t.assertionCount]),
    ).toEqual([["saves", 3, 2]]);
    expect(index.testsIn("ts", "gem", "base.test.ts").map((t) => t.name)).toEqual(["saves"]);
    expect(index.pair({ side: "ruby", package: "gem", file: "base_test.rb" })).toEqual([]);
  });
});

describe("FactIndex built from a config root's manifests", () => {
  let root: string;
  let index: FactIndex;

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), "parity-fact-index-"));
    await cp(FIXTURE, root, { recursive: true });
    const configFile = path.join(root, "parity.config.ts");
    const engine = path.join(import.meta.dirname, "../../../lib/config.ts");
    await writeFile(
      configFile,
      (await readFile(configFile, "utf-8")).replace("@blazetrails/parity/config", engine),
    );
    await parityApi([], root);
    const conventions = compileConventions(await loadParityConfig(root));
    const config = await loadParityConfig(root);
    index = await readIndex(
      path.join(root, "parity", "output"),
      (file, pkg) => rubyFileToTs(file, pkg, true, conventions),
      (pkg) => config.packages.find((p) => p.name === pkg)?.testRoot,
    );
  }, 60_000);

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const ts = (file: string) => ({ side: "ts", package: "fixture-gem", file }) as const;
  const ruby = (file: string) => ({ side: "ruby", package: "fixture-gem", file }) as const;

  it("indexes both sides' classes and members", () => {
    expect(index.packages()).toEqual(["fixture-gem"]);
    expect(index.classes(ts("greeter.ts")).map((c) => [c.name, c.declaration, c.rubyPath])).toEqual(
      [["Greeter", "class", null]],
    );
    expect(index.classes(ruby("farewell.rb")).map((c) => c.rubyPath)).toEqual([
      "FixtureGem",
      "FixtureGem::Farewell",
    ]);
    expect(index.members(ts("greeter.ts")).map((m) => [m.name, m.visibility, m.line])).toEqual([
      ["_name", "private", 2],
      ["constructor", "public", 4],
      ["greet", "public", 8],
    ]);
    const greet = index.member(memberId(ruby("greeter.rb"), "FixtureGem::Greeter", "greet", false));
    expect(greet?.params).toEqual([
      {
        name: "greeting",
        kind: "optional",
        default: "...",
        literal: { kind: "string", value: "Hello" },
      },
    ]);
  });

  it("indexes a member's calls, call arguments, arms and tags", () => {
    const wave = index.member(memberId(ts("farewell.ts"), "Farewell", "wave", false))!;
    expect(index.callsOf(wave).map((c) => c.name)).toEqual([
      ".repeat",
      "@invoked:repeat",
      "repeat",
    ]);
    expect(index.callArgsOf(wave)).toEqual([
      expect.objectContaining({ name: "repeat", args: ["id:times"], recv: "str:bye", line: 2 }),
    ]);
    expect(index.armsOf(wave).map((a) => a.token)).toEqual(["ref:repeat"]);
    expect(index.tagsIn("ts", "fixture-gem")).toEqual([]);
  });

  it("pairs each Ruby file with its TS file under the root's conventions", () => {
    expect(index.pair(ts("farewell.ts"))).toEqual([ruby("farewell.rb")]);
    expect(index.pair(ruby("greeter.rb"))).toEqual([ts("greeter.ts")]);
  });
});
