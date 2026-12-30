import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ClassInfo, MethodInfo, PackageInfo } from "@blazetrails/parity/types";
import {
  FactsStore,
  countsOf,
  dualSpellings,
  factsOf,
  memberReach,
  readSources,
  rubyNamesByTsFile,
  unreadPrivates,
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

describe("readSources", () => {
  let root: string;
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "dead-ports-"));
  });
  afterEach(() => fs.rm(root, { recursive: true, force: true }));

  const write = async (rel: string, text: string): Promise<string> => {
    const file = path.join(root, "packages", rel);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, text);
    return file;
  };
  const read = async (store?: FactsStore) =>
    readSources([path.join(root, "packages")], store ?? (await FactsStore.open(null)));

  it("does not take an app built in a package's tmp-* directory as a port's user", async () => {
    const port = await write("a/lib/a.ts", "export function quote() {}");
    const app = "a/tmp-scaffold-build-x/blog";
    await write(`${app}/b.ts`, 'import { quote } from "../../lib/a.js";\nquote();');
    await write(`${app}/c.html.tse`, "<%= quote() %>");
    const { facts, templates } = await read();
    expect([...facts.keys()]).toEqual([port]);
    expect(templates).toEqual([]);
    const { functions } = facts.get(port)!;
    expect(unreferenced(port, functions, facts, new Map())).toEqual(functions);
  });

  it("fails on a source it cannot read", async () => {
    await write("a/lib/a.ts", "");
    await fs.symlink("gone.ts", path.join(root, "packages/a/lib/b.ts"));
    await expect(read()).rejects.toThrow("ENOENT");
  });

  it("parses only the files whose content changed, to the same facts", async () => {
    const cache = path.join(root, "cache");
    await write("a/lib/a.ts", 'export function a() { this.b(`x${c}y_z`, ":d"); }');
    await write("a/lib/b.ts", 'import { a } from "./a.js";\na.call(new Set());');
    const cold = await FactsStore.open(cache);
    const { facts } = await read(cold);
    expect(cold.parsed).toBe(2);
    await cold.save();

    const warm = await FactsStore.open(cache);
    expect((await read(warm)).facts).toEqual(facts);
    expect(warm.parsed).toBe(0);

    await write("a/lib/b.ts", "a();");
    const edited = await FactsStore.open(cache);
    expect((await read(edited)).facts).toEqual((await read()).facts);
    expect(edited.parsed).toBe(1);
    const [entry] = await fs.readdir(path.join(cache, "dead-ports"));
    await fs.writeFile(path.join(cache, "dead-ports", entry), "{");
    const damaged = await FactsStore.open(cache);
    expect((await read(damaged)).facts).toEqual((await read()).facts);
  });
});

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

  it("takes a package import as a call only in the package it names", () => {
    const at = "/packages/arel/lib/a.ts";
    const from = (pkg: string) => `import { quote } from "@blazetrails/${pkg}/a";\nquote();`;
    const run = (pkg: string) =>
      dead(at, { [at]: "export function quote() {}", "/packages/x/lib/b.ts": from(pkg) });
    expect([run("arel"), run("mail")]).toEqual([[], ["uncalled quote"]]);
  });

  it("does not take a parameter or a local of the same name as a call", () => {
    const own = `function release() {}
      class Pool { lease() { const release = true; return release; } }
      const { release: held } = new Pool();
      const leave = (release: { hold(): void }) => release.hold();`;
    expect(dead("/lib/a.ts", { "/lib/a.ts": own })).toEqual(["unwired release", "unwired leave"]);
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
    const lease = { name: "connection_lease", hidden: true, core: false };
    expect(names.get("connectionLease")).toEqual(lease);
    expect(names.get("size")).toEqual({ name: "size", hidden: false, core: false });
  });

  it("does not hide a `# :doc:` private, which an app calls", () => {
    const reject = { name: "reject", visibility: "private", docVisibility: "public" } as const;
    const ruby = pkgOf({
      Base: fixtureClass({ file: "base.rb", instanceMethods: [fixtureMethod(reject)] }),
    });
    expect(rubyNamesByTsFile(ruby, "actioncable").get("base.ts")!.get("reject")!.hidden).toBe(
      false,
    );
  });
});

const pkgOf = (classes: Record<string, ClassInfo>): PackageInfo => ({ classes, modules: {} });

describe("parity:api:dead, dual spellings", () => {
  const method = (name: string, line: number): MethodInfo => fixtureMethod({ name, line });
  const at = (file: string, name: string, instanceMethods: MethodInfo[], over = {}) => ({
    [`${file}:${name}`]: fixtureClass({ name, file, instanceMethods, ...over }),
  });
  const packages = (mine: string, ...base: string[]) => ({
    activerecord: pkgOf({
      ...at(
        "base.ts",
        "Base",
        base.map((n) => method(n, 1)),
      ),
      ...at("pg.ts", "Pg", [method(mine, 2)], { superclass: "Base", superclassFile: "base.ts" }),
      ...at("other.ts", "Other", [method("isIndexNameExists", 3)]),
    }),
  });
  const ruby = (...names: string[]) => new Map([["activerecord:base.ts", new Set(names)]]);

  it("reports indexNameExists under a base isIndexNameExists, with each file:line", () => {
    const pair = packages("indexNameExists", "isIndexNameExists");
    const found = dualSpellings(pair, "activerecord", ruby("index_name_exists?"));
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
    expect(of(["key?"], "key", "isKey")).toHaveLength(1);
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

  it("reports a spelling the class includes from a module in another file", () => {
    const included = packages("isValid", "isIndexNameExists");
    const statements = { ...method("indexNameExists", 7), declaredIn: "pg/statements.ts" };
    included.activerecord.classes["pg.ts:Pg"].instanceMethods.push(statements);
    const names = new Map([["activerecord:pg/statements.ts", new Set(["index_name_exists?"])]]);
    const [found] = dualSpellings(included, "activerecord", names);
    expect(found.sites[0]).toBe("activerecord/pg/statements.ts:7 Pg#indexNameExists");
  });

  it("names two spellings on unrelated classes as advisory", () => {
    const { activerecord } = packages("indexNameExists");
    const names = new Set(["index_name_exists?"]);
    expect(unrelatedSpellings(activerecord, names, "activerecord")).toEqual([
      "index_name_exists?: activerecord/other.ts:3 Other#isIndexNameExists, " +
        "activerecord/pg.ts:2 Pg#indexNameExists",
    ]);
  });
});

describe("parity:api:dead, private methods", () => {
  const FILE = "pool.ts";
  /** The members of `Pool` found dead when `source` is its file and `template` a template. */
  const unread = (
    source: string,
    template = "",
    extra: Record<string, string> = {},
    kind = "classes",
  ) => {
    const members = ["leaseConnection", "constructor", "size"].map((name) =>
      fixtureMethod({ name, line: 1 }),
    );
    const pool = fixtureClass({ name: "Pool", file: FILE, instanceMethods: members });
    const info = { ...pkgOf({}), [kind]: { "pool.ts:Pool": pool } };
    const ruby = (name: string, hidden = true) => ({ name, hidden, core: false });
    const names = new Map([
      ["leaseConnection", ruby("lease_connection")],
      ["constructor", ruby("initialize")],
      ["size", ruby("size", false)],
    ]);
    const facts = new Map(
      Object.entries({ [FILE]: source, ...extra }).map(([at, text]) => [at, factsOf(text, at)]),
    );
    const reached = memberReach(facts.values(), [template]);
    const found = unreadPrivates(
      info,
      "activerecord",
      () => names,
      (at) => facts.get(at),
      reached,
    );
    return found.map((f) => `${f.shape} ${f.sites[0]}`);
  };
  const POOL = "export class Pool { constructor() {} leaseConnection() {} size() {} }";
  const DEAD = ["unreadPrivate activerecord/pool.ts:1 Pool#leaseConnection"];

  it("reports a private method nothing reads, and neither a public one nor a constructor", () => {
    expect(unread(POOL)).toEqual(DEAD);
  });

  it("counts neither recursion, an assignment nor a type as a read", () => {
    const own = `class Pool { leaseConnection() { return super.leaseConnection(); } }
      Pool.prototype.leaseConnection = f;
      type Lease = Pool["leaseConnection"];`;
    expect(unread(own)).toEqual(DEAD);
  });

  it("passes one reached only through a string name, a template or a generator's template", () => {
    for (const use of [
      'rbFSend(pool, "leaseConnection");',
      'beforeSave(":lease_connection");',
      'rbFSend(pool, "lease" + kind);',
      "const name = `lease${kind}`;\npool[name]();",
      "const { leaseConnection: lease } = pool;",
      "class Other { #leaseConnection() {} f() { this.#leaseConnection(); } }",
    ])
      expect(unread(`${POOL}\n${use}`), use).toEqual([]);
    expect(unread(POOL, "<%= this.leaseConnection() %>")).toEqual([]);
    expect(unread(POOL, "leaseConnection")).toEqual(DEAD);
  });

  it("counts a bare name as a read of a module's member only", () => {
    for (const use of [
      "leaseConnection(); [leaseConnection];",
      "(leaseConnection: F) => leaseConnection();",
    ])
      expect(unread(`import { leaseConnection } from "./x"; ${POOL} ${use}`), use).toEqual(DEAD);
    expect(unread(`${POOL} [leaseConnection];`, "", {}, "modules")).toEqual([]);
    const recursion = `${POOL} namespace Pool { function leaseConnection() { leaseConnection(); } }`;
    expect(unread(recursion, "", {}, "modules")).toEqual(DEAD);
  });

  it("counts a read under an object key or a field of its own name", () => {
    for (const use of [
      "toJSON() { return { leaseConnection: this.leaseConnection() }; }",
      "leaseConnection = this.leaseConnection();",
    ])
      expect(unread(`class Pool { ${use} }`), use).toEqual([]);
    const arrow = "const pool = { leaseConnection: () => this.leaseConnection() };";
    expect(unread(arrow)).toEqual(DEAD);
  });

  it("counts an assignment as a read of a setter", () => {
    const set = "class Pool { set leaseConnection(v) {} init() { this.leaseConnection = 1; } }";
    expect(unread(set)).toEqual([]);
    expect(unread("class Pool { set leaseConnection(v) {} }")).toEqual(DEAD);
  });

  it("passes one reached only from a subclass", () => {
    const sub = "class NullPool extends Pool { checkout() { return this.leaseConnection(); } }";
    expect(unread(POOL, "", { "null-pool.ts": sub })).toEqual([]);
  });

  it("passes only the spelling the Ruby runtime calls of a hook", () => {
    const at = { visibility: "private", file: "pool.rb" } as const;
    const hooks = {
      ...{ method_missing: "methodMissing", "respond_to_missing?": "respondToMissing" },
      ...{ "respond_to?": "isRespondTo", const_missing: "constMissing" },
      ...{ initialize_copy: "initializeCopy", initialize_dup: "initializeDup" },
      ...{ initialize_clone: "initializeClone", _dump: "_dump", _load: "_load" },
      ...{ marshal_dump: "marshalDump", marshal_load: "marshalLoad" },
      ...{ append_features: "appendFeatures", prepend_features: "prependFeatures" },
      ...{ to_ary: "toAry", to_hash: "toHash", to_path: "toPath", to_io: "toIo", coerce: "coerce" },
      ...{ to_int: "toInt", to_s: "toString", to_sym: "toSym", to_a: "toA" },
      ...{ to_i: "toI", to_f: "toF", to_r: "toR" },
    };
    const rubyNames = [...Object.keys(hooks), "included", "to_proc"];
    const methods = rubyNames.map((name) => fixtureMethod({ name, ...at }));
    const ruby = pkgOf({ Pool: fixtureClass({ file: "pool.rb", instanceMethods: methods }) });
    const names = rubyNamesByTsFile(ruby, "activerecord").get("pool.ts")!;
    const found = (members: string[]) => {
      const instanceMethods = members.map((name) => fixtureMethod({ name, line: 1 }));
      const pool = fixtureClass({ name: "Pool", file: FILE, instanceMethods });
      const info = pkgOf({ "pool.ts:Pool": pool });
      const none = () => undefined;
      return unreadPrivates(info, "activerecord", () => names, none, memberReach([]));
    };
    const called = Object.values(hooks);
    expect(called.filter((name) => names.get(name)?.hidden !== true)).toEqual([]);
    expect(found(called)).toEqual([]);
    expect(found(["isRespondToMissing", "included", "toProc"])).toHaveLength(3);
  });

  it("does not take a private load, spelled _load, for the hook", () => {
    const load = { name: "load", visibility: "private", file: "pool.rb" } as const;
    const ruby = pkgOf({
      Pool: fixtureClass({ file: "pool.rb", instanceMethods: [fixtureMethod(load)] }),
    });
    const names = rubyNamesByTsFile(ruby, "activerecord").get("pool.ts")!;
    const instanceMethods = [fixtureMethod({ name: "_load", line: 1 })];
    const pool = fixtureClass({ name: "Pool", file: FILE, instanceMethods });
    const info = pkgOf({ "pool.ts:Pool": pool });
    const none = () => undefined;
    expect(unreadPrivates(info, "activerecord", () => names, none, memberReach([]))).toHaveLength(
      1,
    );
  });
});
