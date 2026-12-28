import { describe, expect, it } from "vitest";
import type { ApiManifest, ClassInfo, MethodInfo } from "@blazetrails/parity/types";
import { countsOf, renderRow, visibilityRows } from "../../lib/api-compare/lint-visibility.js";

const m = (
  name: string,
  visibility: MethodInfo["visibility"] = "public",
  extra: Partial<MethodInfo> = {},
): MethodInfo => ({ name, visibility, params: [], ...extra });

const entity = (name: string, file: string, over: Partial<ClassInfo> = {}): ClassInfo => ({
  name,
  file,
  includes: [],
  extends: [],
  instanceMethods: [],
  classMethods: [],
  ...over,
});

type Entities = Record<string, ClassInfo>;

const manifest = (
  source: "ruby" | "ts",
  classes: Entities,
  modules: Entities = {},
  fileFunctions: Record<string, MethodInfo[]> = {},
): ApiManifest =>
  ({ source, packages: { activemodel: { classes, modules, fileFunctions } } }) as never;

const names = (ts: ApiManifest, ruby: ApiManifest, hidden = true): string[] =>
  visibilityRows({ ts, ruby }, ["activemodel"], hidden).map((r) => `${r.tsOwner}.${r.tsName}`);

const pool = (over: Partial<ClassInfo>) => ({
  "ActiveModel::Pool": entity("Pool", "pool.rb", over),
});
const leasing = (over: Partial<ClassInfo>) => ({
  "ActiveModel::Leasing": entity("Leasing", "leasing.rb", over),
});
const tsPool = (over: Partial<ClassInfo>) =>
  manifest("ts", { "pool.ts:Pool": entity("Pool", "pool.ts", over) });

describe("parity:api:visibility", () => {
  const ruby = manifest(
    "ruby",
    pool({
      instanceMethods: [
        m("build_lease", "private", { line: 12 }),
        m("guard_lease", "protected"),
        m("initialize", "private"),
        m("lease"),
      ],
    }),
  );

  it("reports a Rails-private or protected method ported public, with its Ruby line", () => {
    const instanceMethods = ["buildLease", "guardLease", "constructor", "lease"].map((n) => m(n));
    const rows = visibilityRows({ ts: tsPool({ instanceMethods }), ruby }, ["activemodel"]);
    expect(rows.map(renderRow)).toEqual([
      "activemodel/pool.ts Pool.buildLease: private → public (pool.rb:12 build_lease)",
      "activemodel/pool.ts Pool.guardLease: protected → public (pool.rb:? guard_lease)",
    ]);
    expect(countsOf(rows, ["activemodel", "arel"])).toEqual({ activemodel: 2, arel: 0 });
  });

  it("passes a private, protected or @internal port, which other marks count", () => {
    const instanceMethods = [
      m("buildLease", "public", { internal: true }),
      m("guardLease", "protected", { internal: true }),
    ];
    expect(names(tsPool({ instanceMethods }), ruby)).toEqual([]);
  });

  it("holds an instance and a class member to their own halves", () => {
    const halves = manifest(
      "ruby",
      pool({ instanceMethods: [m("lease", "private")], classMethods: [m("lease")] }),
    );
    expect(names(tsPool({ instanceMethods: [m("lease")] }), halves)).toEqual(["Pool.lease"]);
    expect(names(tsPool({ classMethods: [m("lease")] }), halves)).toEqual([]);
  });

  it("reads a mixed-in private through the include graph, a class's own def first", () => {
    const mixin = leasing({ instanceMethods: [m("build_lease", "private")] });
    const ts = tsPool({ instanceMethods: [m("buildLease")] });
    const includes = ["Leasing"];
    expect(names(ts, manifest("ruby", pool({ includes }), mixin))).toEqual(["Pool.buildLease"]);
    const own = pool({ includes, instanceMethods: [m("build_lease")] });
    expect(names(ts, manifest("ruby", own, mixin))).toEqual([]);
  });

  it("lets the later of two includes win, and the first argument of one", () => {
    const mixins = {
      "ActiveModel::A": entity("A", "a.rb", { instanceMethods: [m("build_lease", "private")] }),
      "ActiveModel::B": entity("B", "b.rb", { instanceMethods: [m("build_lease")] }),
    };
    const ts = tsPool({ instanceMethods: [m("buildLease")] });
    const rows = (...statements: string[][]) => {
      const mixinOrder = statements.map((names) => ({ kind: "include" as const, names }));
      const over = { includes: statements.flat(), mixinOrder };
      return names(ts, manifest("ruby", pool(over), mixins));
    };
    expect(rows(["A"], ["B"])).toEqual([]);
    expect(rows(["B"], ["A"])).toEqual(["Pool.buildLease"]);
    expect(rows(["A", "B"])).toEqual(["Pool.buildLease"]);
  });

  it("lets an alias shadow a mixed-in private", () => {
    const mixin = leasing({ instanceMethods: [m("build_lease", "private")] });
    const instanceMethods = [m("build_lease", "public", { notes: "alias" })];
    const aliased = manifest("ruby", pool({ includes: ["Leasing"], instanceMethods }), mixin);
    expect(names(tsPool({ instanceMethods: [m("buildLease")] }), aliased)).toEqual([]);
  });

  it("does not extend a module's own singleton methods onto the host", () => {
    const mixin = leasing({
      instanceMethods: [m("guard_lease", "private")],
      classMethods: [m("build_lease", "private"), m("guard_lease")],
    });
    const extended = manifest("ruby", pool({ extends: ["Leasing"] }), mixin);
    const classMethods = [m("buildLease"), m("guardLease")];
    expect(names(tsPool({ classMethods }), extended)).toEqual(["Pool.guardLease"]);
  });

  it("passes a spelling a public method of the entity also has", () => {
    const both = manifest("ruby", pool({ instanceMethods: [m("lease?", "private"), m("lease")] }));
    expect(names(tsPool({ instanceMethods: [m("lease")] }), both)).toEqual([]);
  });

  it("passes a setter under a public writer, and a name its `_name` twin ports", () => {
    const instanceMethods = [m("lease", "private"), m("lease="), m("query", "private")];
    const both = manifest("ruby", pool({ instanceMethods }));
    const setter = m("lease", "public", { writer: true });
    const _query = m("_query", "private", { missingRailsNames: ["query"] });
    expect(names(tsPool({ instanceMethods: [setter, m("query"), _query] }), both)).toEqual([]);
    expect(names(tsPool({ instanceMethods: [m("lease"), m("query")] }), both)).toEqual([
      "Pool.lease",
      "Pool.query",
    ]);
  });

  it("holds a top-level function to every entity of its file", () => {
    const fns = { "pool.ts": [m("buildLease")] };
    const ts = manifest("ts", {}, {}, fns);
    expect(names(ts, ruby)).toEqual(["null.buildLease"]);
    const Queue = entity("Queue", "pool.rb", { instanceMethods: [m("build_lease")] });
    const both = { ...ruby.packages.activemodel.classes, Queue } as Entities;
    expect(names(ts, manifest("ruby", both))).toEqual([]);
  });

  it("finds a method reopened in another file at that file's port", () => {
    const reopened = pool({ instanceMethods: [m("build_lease", "private", { file: "lease.rb" })] });
    const ts = manifest("ts", {}, {}, { "lease.ts": [m("buildLease")] });
    expect(names(ts, manifest("ruby", reopened))).toEqual(["null.buildLease"]);
  });

  it("leaves out an alias, a skipped name, an ivar's mirror and a class Ruby lacks", () => {
    const alias = m("lease_all", "private", { notes: "alias" });
    const hidden = [alias, m("inspect", "private"), m("size", "private")];
    const skipped = manifest("ruby", pool({ instanceMethods: hidden }));
    const instanceMethods = [m("leaseAll"), m("inspect"), m("_size")];
    expect(names(tsPool({ instanceMethods }), skipped)).toEqual([]);
    const helper = entity("Helper", "pool.ts", { instanceMethods: [m("buildLease")] });
    expect(names(manifest("ts", { "pool.ts:Helper": helper }), ruby)).toEqual([]);
  });

  it("counts an alias whose target the extractor resolved", () => {
    const alias = m("lease_all", "private", { notes: "alias", aliasResolved: true });
    const resolved = manifest("ruby", pool({ instanceMethods: [alias] }));
    expect(names(tsPool({ instanceMethods: [m("leaseAll")] }), resolved)).toEqual([
      "Pool.leaseAll",
    ]);
  });

  it("holds a `# :doc:` private to Ruby's visibility, on a class member alone", () => {
    const documented = manifest(
      "ruby",
      pool({ instanceMethods: [m("build_lease", "private", { docVisibility: "public" })] }),
    );
    const open = tsPool({ instanceMethods: [m("buildLease")] });
    const hidden = tsPool({ instanceMethods: [m("buildLease", "protected")] });
    expect(names(open, documented)).toEqual(["Pool.buildLease"]);
    expect(names(hidden, documented)).toEqual([]);
    expect(names(hidden, documented, false)).toEqual([]);
    const fns = { "pool.ts": [m("buildLease")] };
    expect(names(manifest("ts", {}, {}, fns), documented)).toEqual([]);
    const seat = m("buildLease", "public", { aliasParams: [] } as Partial<MethodInfo>);
    expect(names(tsPool({ instanceMethods: [seat] }), documented)).toEqual([]);
  });

  it("does not report an unexported function assigned to a public member", () => {
    const fns = { "pool.ts": [m("lease", "private", { internal: true })] };
    const seated = { "pool.ts:Pool": entity("Pool", "pool.ts", { instanceMethods: [m("lease")] }) };
    expect(names(manifest("ts", {}, {}, fns), ruby, false)).toEqual(["null.lease"]);
    expect(names(manifest("ts", seated, {}, fns), ruby, false)).toEqual([]);
    const sectioned = { "pool.ts": [{ ...fns["pool.ts"][0], publicSeat: true }] };
    expect(names(manifest("ts", {}, {}, sectioned), ruby, false)).toEqual([]);
  });

  it("reports a Rails-public method ported private only as the inverse", () => {
    const ts = tsPool({ instanceMethods: [m("lease", "private", { internal: true })] });
    expect(names(ts, ruby)).toEqual([]);
    expect(names(ts, ruby, false)).toEqual(["Pool.lease"]);
  });
});
