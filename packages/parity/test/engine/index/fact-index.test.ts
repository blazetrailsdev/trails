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
import { readIndex } from "../../../lib/engine/index/from-manifests.js";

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
    superclass: null,
    includes: [],
    prepends: [],
    extends: [],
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
    index = await readIndex(path.join(root, "parity", "output"), (file, pkg) =>
      rubyFileToTs(file, pkg, true, conventions),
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
    expect(index.tagsIn("ts", "fixture-gem").map((t) => [t.tag, t.file, t.subject])).toEqual([
      ["internal", "greeter.ts", memberId(ts("greeter.ts"), "Greeter", "_name", false)],
    ]);
  });

  it("pairs each Ruby file with its TS file under the root's conventions", () => {
    expect(index.pair(ts("farewell.ts"))).toEqual([ruby("farewell.rb")]);
    expect(index.pair(ruby("greeter.rb"))).toEqual([ts("greeter.ts")]);
  });
});
