import { describe, expect, it } from "vitest";
import type { ClassInfo, MethodInfo, PackageInfo } from "@blazetrails/parity/types";
import {
  countsOf,
  dualSpellings,
  factsOf,
  rubyNamesByTsFile,
  unreferenced,
  unrelatedSpellings,
  type Users,
} from "../../lib/api-compare/lint-dead-ports.js";

const fixtureMethod = (over: Partial<MethodInfo>): MethodInfo => ({
  name: "m",
  visibility: "public",
  params: [],
  ...over,
});
const fixtureClass = (over: Partial<ClassInfo>): ClassInfo => ({
  name: "C",
  includes: [],
  extends: [],
  instanceMethods: [],
  classMethods: [],
  ...over,
});

const SCHEMA = "/lib/sqlite3/schema-statements.ts";
const ADAPTER = "/lib/sqlite3-adapter.ts";
const BODY = "function validateIndexLengthBang(this: Adapter, internal = false) {}";

/** The names of `file`'s functions nothing in `sources` names. */
function dead(file: string, sources: Record<string, string>): string[] {
  const facts = new Map(Object.entries(sources).map(([at, text]) => [at, factsOf(text, at)]));
  const users: Users = new Map();
  for (const [at, { imports }] of facts)
    for (const use of imports)
      users.set(use.imported, [...(users.get(use.imported) ?? []), { file: at, use }]);
  const { functions } = facts.get(file)!;
  return unreferenced(file, functions, facts, users).map(
    (fn) => `${fn.exported ? "uncalled" : "unwired"} ${fn.name}`,
  );
}

describe("parity:api:dead, functions", () => {
  const wired =
    'import { validateIndexLengthBang as v } from "./sqlite3/schema-statements.js";\n' +
    "export class SQLite3Adapter {}\nSQLite3Adapter.prototype.validateIndexLengthBang = v;";

  it("passes validateIndexLengthBang exported and assigned, and reds it with either reverted", () => {
    expect(dead(SCHEMA, { [SCHEMA]: `export ${BODY}`, [ADAPTER]: wired })).toEqual([]);
    expect(dead(SCHEMA, { [SCHEMA]: BODY, [ADAPTER]: "export class SQLite3Adapter {}" })).toEqual([
      "unwired validateIndexLengthBang",
    ]);
    const unassigned = wired.split("\n").slice(0, 2).join("\n");
    expect(dead(SCHEMA, { [SCHEMA]: `export ${BODY}`, [ADAPTER]: unassigned })).toEqual([
      "uncalled validateIndexLengthBang",
    ]);
  });

  it("finds connectionLease(pool) beside calls to the method it forwards to", () => {
    const pool = `export class Pool {
      _connectionLease() {}
      connectionLease() { return this._connectionLease(); }
    }
    export function connectionLease(pool: Pool) { return pool._connectionLease(); }`;
    expect(dead("/lib/pool.ts", { "/lib/pool.ts": pool })).toEqual(["uncalled connectionLease"]);
  });

  it("counts neither recursion, a typeof type nor a re-export as a reference", () => {
    const at = "/lib/a.ts";
    const source = `export function walk() { walk(); }
      export interface Host { walk: typeof walk }`;
    const index = 'export { walk } from "./a.js";\nexport * from "./a.js";';
    expect(dead(at, { [at]: source, "/lib/index.ts": index })).toEqual(["uncalled walk"]);
  });

  it("follows a call, a module object, a namespace and a barrel", () => {
    const at = "/lib/a.ts";
    const source = "export function a() {}\nexport function b() {}";
    const uses = [
      'import { a, b } from "./a.js";\na.call(1);\nexport const Mod = { b };',
      'import * as A from "./a.js";\nA.a();\nstaticHost(A.b);',
      'import * as A from "./a.js";\ninclude(Base, A);',
      'import { a, b } from "./index.js";\na();\nb();',
    ];
    const index = 'export * from "./a.js";';
    for (const use of uses)
      expect(dead(at, { [at]: source, "/lib/index.ts": index, "/lib/b.ts": use }), use).toEqual([]);
  });

  it("does not take a same-named import of another file's function", () => {
    const own = "export function quote() {}";
    const user = 'import { quote } from "./b.js";\nquote();';
    expect(dead("/lib/a.ts", { "/lib/a.ts": own, "/lib/b.ts": own, "/lib/c.ts": user })).toEqual([
      "uncalled quote",
    ]);
  });

  it("knows a name Ruby makes private, unless another definition of it is public", () => {
    const at = { visibility: "private", file: "pool.rb" } as const;
    const ruby = pkgOf({
      Pool: fixtureClass({
        file: "pool.rb",
        instanceMethods: [
          fixtureMethod({ name: "connection_lease", ...at }),
          fixtureMethod({ name: "size", ...at }),
          fixtureMethod({ name: "size", file: "pool.rb" }),
        ],
      }),
    });
    const names = rubyNamesByTsFile(ruby, "activerecord").get("pool.ts")!;
    expect(names.get("connectionLease")).toEqual({
      name: "connection_lease",
      hidden: true,
      core: false,
    });
    expect(names.get("size")).toEqual({ name: "size", hidden: false, core: false });
  });
});

const pkgOf = (classes: Record<string, ClassInfo>): PackageInfo => ({ classes, modules: {} });

describe("parity:api:dead, dual spellings", () => {
  const method = (name: string, line: number): MethodInfo => fixtureMethod({ name, line });
  const packages = (mine: string, ...base: string[]) => ({
    activerecord: pkgOf({
      "base.ts:Base": fixtureClass({
        name: "Base",
        file: "base.ts",
        instanceMethods: base.map((n) => method(n, 1)),
      }),
      "pg.ts:Pg": fixtureClass({
        name: "Pg",
        file: "pg.ts",
        superclass: "Base",
        superclassFile: "base.ts",
        instanceMethods: [method(mine, 2)],
      }),
      "other.ts:Other": fixtureClass({
        name: "Other",
        file: "other.ts",
        instanceMethods: [method("isIndexNameExists", 3)],
      }),
    }),
  });
  const ruby = (...names: string[]) => new Map([["activerecord:base.ts", new Set(names)]]);

  it("reports indexNameExists under a base isIndexNameExists, with each file:line", () => {
    const found = dualSpellings(
      packages("indexNameExists", "isIndexNameExists"),
      "activerecord",
      ruby("index_name_exists?"),
    );
    expect(found).toEqual([
      {
        package: "activerecord",
        shape: "dualSpelling",
        rubyName: "index_name_exists?",
        sites: [
          "activerecord/pg.ts:2 Pg#indexNameExists",
          "activerecord/base.ts:1 Base#isIndexNameExists",
        ],
      },
    ]);
    expect(countsOf(found)).toEqual({ activerecord: { dualSpelling: 1 } });
  });

  it("passes one spelling, two Ruby methods, and an override of either ancestor spelling", () => {
    const of = (names: string[], mine: string, ...base: string[]) =>
      dualSpellings(packages(mine, ...base), "activerecord", ruby(...names));
    expect(of(["index_name_exists?"], "isIndexNameExists", "isIndexNameExists")).toEqual([]);
    expect(of(["key", "key?"], "key", "isKey")).toEqual([]);
    expect(of(["key?"], "key", "isKey")).toEqual([]);
    const pairs = of(["empty?"], "isEmpty", "isEmpty", "empty").map((f) => f.sites[0]);
    expect(pairs).toEqual(["activerecord/base.ts:1 Base#isEmpty"]);
  });

  it("reports a class that defines both spellings itself", () => {
    const both = packages("isBelongsTo");
    both.activerecord.classes["pg.ts:Pg"].instanceMethods.push(method("belongsTo", 5));
    const [found] = dualSpellings(both, "activerecord", ruby("belongs_to?"));
    expect(found.sites).toEqual([
      "activerecord/pg.ts:2 Pg#isBelongsTo",
      "activerecord/pg.ts:5 Pg#belongsTo",
    ]);
  });

  it("names two spellings on unrelated classes as advisory", () => {
    const { activerecord } = packages("indexNameExists");
    expect(
      unrelatedSpellings(activerecord, new Set(["index_name_exists?"]), "activerecord"),
    ).toEqual([
      "index_name_exists?: activerecord/other.ts:3 Other#isIndexNameExists, " +
        "activerecord/pg.ts:2 Pg#indexNameExists",
    ]);
  });
});
