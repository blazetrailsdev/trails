import { mkdtemp, mkdir, writeFile, rm, utimes } from "fs/promises";
import { tmpdir } from "os";
import * as path from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  API_MANIFEST,
  LOCKFILE,
  TEST_MANIFEST,
  findMethods,
  findTests,
  grepVendor,
  railsFind,
  rubyPath,
  type FindOutput,
} from "../lib/rails-find.js";
import { main as explain } from "../lib/explain.js";

vi.mock("fs", async (importOriginal) => {
  const fs = await importOriginal<typeof import("fs")>();
  const gems: Record<string, string> = {
    "/lib/global_id.rb": "class GlobalID\n  def self.deprecator\n",
    "/lib/global_id/global_id.rb": "class GlobalID\n  class << self\n    def create(model)\n",
    "/lib/connection_pool.rb": "",
  };
  const gemFile = (file: unknown) =>
    /\/vendor\/(?:globalid|connection_pool)\/[^/]+(.*)/.exec(String(file))?.[1];
  return {
    ...fs,
    existsSync: (file: string) =>
      (gemFile(file) ?? "") in gems || (!gemFile(file) && fs.existsSync(file)),
    readFileSync: (...args: Parameters<typeof fs.readFileSync>) =>
      gems[gemFile(args[0]) ?? ""] ?? fs.readFileSync(...args),
  };
});

const TEST_MANIFEST_FIXTURE = {
  packages: {
    activerecord: {
      files: [
        {
          file: "active_record_schema_test.rb",
          testCases: [
            {
              path: "ActiveRecordSchemaTest > has primary key",
              description: "has primary key",
              file: "active_record_schema_test.rb",
              line: 25,
            },
          ],
        },
      ],
    },
  },
};

const API_MANIFEST_FIXTURE = {
  packages: {
    activerecord: {
      classes: {
        "ActiveRecord::Base": {
          instanceMethods: [{ name: "save", file: "persistence.rb", line: 60 }],
          classMethods: [{ name: "find_by", file: "querying.rb", line: 80 }],
        },
      },
      modules: {},
      fileConstants: {
        "version.rb": { VERSION: { kind: "expr" } },
      },
    },
  },
};

describe("findTests", () => {
  it("matches a description substring or synthesized test_ name → vendor file:line", () => {
    const [r] = findTests(TEST_MANIFEST_FIXTURE as never, "primary key");
    expect(r).toMatchObject({
      mode: "test",
      file: "vendor/rails/v8.1.4.1/activerecord/test/cases/active_record_schema_test.rb",
      line: 25,
    });
    expect(findTests(TEST_MANIFEST_FIXTURE as never, "test_has_primary_key")).toHaveLength(1);
  });

  it("synthesizes the Rails method name preserving punctuation (gsub(/\\s+/) only)", () => {
    const tc = { path: "T > x", description: "doesn't raise when a != b", file: "t.rb", line: 7 };
    const fixture = { packages: { activerecord: { files: [{ file: "t.rb", testCases: [tc] }] } } };
    // Rails method: test_doesn't_raise_when_a_!=_b — punctuation survives, only
    // whitespace runs collapse. A sanitizing regex would drop `'`/`!=` and miss.
    const [r] = findTests(fixture as never, "test_doesn't_raise_when_a_!=_b");
    expect(r).toMatchObject({ mode: "test", line: 7, exact: true });
  });
});

describe("findMethods", () => {
  it("resolves instance/class methods and file constants to lib file:line", () => {
    const [inst] = findMethods(API_MANIFEST_FIXTURE as never, "save");
    expect(inst).toMatchObject({
      mode: "method",
      file: "vendor/rails/v8.1.4.1/activerecord/lib/active_record/persistence.rb",
      line: 60,
      label: "ActiveRecord::Base#save", // # for instance
    });
    expect(findMethods(API_MANIFEST_FIXTURE as never, "find_by")[0].label).toBe(
      "ActiveRecord::Base.find_by", // . for class method
    );
    expect(findMethods(API_MANIFEST_FIXTURE as never, "VERSION")[0]).toMatchObject({
      mode: "constant",
      label: "VERSION",
    });
  });
});

describe("rubyPath", () => {
  it.each([
    ["connection-pool", "connection_pool.rb", "/lib/connection_pool.rb"],
    ["solid-cache", "entry.rb", "/app/models/solid_cache/entry.rb"],
  ])("finds %s's %s outside its lib directory", (pkg, file, at) => {
    const found = rubyPath(pkg, { name: "x", file }, (path) => String(path).endsWith(at));
    expect(found).toMatch(new RegExp(`^vendor/.*${at}$`));
  });

  it.each([
    ["create", "lib/global_id/global_id.rb", 3],
    ["deprecator", "lib/global_id.rb", 2],
  ])("tells a lib file from the entry file of its basename by GlobalID.%s", (name, at, line) => {
    const fixture = {
      packages: {
        globalid: {
          classes: {
            GlobalID: { instanceMethods: [], classMethods: [{ name, file: "global_id.rb", line }] },
          },
          modules: {},
        },
      },
    };
    expect(findMethods(fixture as never, name)).toMatchObject([
      { file: expect.stringMatching(new RegExp(`^vendor/globalid/[^/]+/${at}$`)), line },
    ]);
  });

  it("places a method and a constant of an entry file beside the lib directory", () => {
    const file = "connection_pool.rb";
    const fixture = {
      packages: {
        "connection-pool": {
          classes: {
            ConnectionPool: {
              instanceMethods: [{ name: "discard_current_connection", file, line: 115 }],
              classMethods: [],
            },
          },
          modules: {},
          fileConstants: { [file]: { DEFAULTS: { kind: "expr" } } },
        },
      },
    };
    const at = expect.stringMatching(/^vendor\/connection_pool\/[^/]+\/lib\/connection_pool\.rb$/);
    expect(findMethods(fixture as never, "discard_current_connection")).toMatchObject([
      { file: at, line: 115 },
    ]);
    expect(findMethods(fixture as never, "DEFAULTS")).toMatchObject([
      { mode: "constant", file: at },
    ]);
  });
});

async function writeManifests(root: string, test: unknown, api: unknown): Promise<void> {
  await mkdir(path.join(root, path.dirname(TEST_MANIFEST)), { recursive: true });
  await mkdir(path.join(root, path.dirname(API_MANIFEST)), { recursive: true });
  await writeFile(path.join(root, TEST_MANIFEST), JSON.stringify(test));
  await writeFile(path.join(root, API_MANIFEST), JSON.stringify(api));
}

describe("grepVendor + railsFind fallback", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "rails-find-"));
    const arDir = path.join(root, "vendor/rails/v8.1.4.1/activerecord/lib/active_record");
    await mkdir(arDir, { recursive: true });
    await writeFile(
      path.join(arDir, "sample.rb"),
      "class Sample\n  def unique_marker_token\n  end\nend\n",
    );
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("greps vendored .rb files and reports file:line relative to root", async () => {
    const results = await grepVendor(root, "unique_marker_token");
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      mode: "grep",
      file: "vendor/rails/v8.1.4.1/activerecord/lib/active_record/sample.rb",
      line: 2,
    });
  });

  it("railsFind falls back to grep when no manifest matches", async () => {
    const { results, modes } = await railsFind(root, "unique_marker_token");
    expect(modes).toEqual(["grep"]);
    expect(results).toHaveLength(1);
  });

  it("railsFind prefers index hits over grep when manifests are present", async () => {
    await writeManifests(root, TEST_MANIFEST_FIXTURE, API_MANIFEST_FIXTURE);
    const { modes } = await railsFind(root, "save");
    expect(modes).toEqual(["method"]);
  });

  it("flags a used manifest older than the vendor lockfile as stale", async () => {
    await writeManifests(root, TEST_MANIFEST_FIXTURE, API_MANIFEST_FIXTURE);
    // Lockfile newer than the manifests → the used api manifest is stale.
    await writeFile(path.join(root, LOCKFILE), "{}");
    const future = new Date(Date.now() + 60_000);
    await utimes(path.join(root, LOCKFILE), future, future);
    const { stale } = await railsFind(root, "save");
    expect(stale).toEqual([API_MANIFEST]);
    // Fresh manifests (lockfile older) → nothing flagged.
    const old = new Date(Date.now() - 60_000);
    await utimes(path.join(root, LOCKFILE), old, old);
    expect((await railsFind(root, "save")).stale).toEqual([]);
  });

  it("drops substring noise when an exact hit exists, restored by --all", async () => {
    // `primary_key` is an exact method name but only a substring of the test
    // description "has primary key" (→ test_has_primary_key).
    const api = {
      packages: {
        activerecord: {
          classes: {
            "ActiveRecord::Base": {
              instanceMethods: [{ name: "primary_key", file: "core.rb", line: 5 }],
              classMethods: [],
            },
          },
          modules: {},
        },
      },
    };
    await writeManifests(root, TEST_MANIFEST_FIXTURE, api);

    const { results, exactOnly, suppressed } = await railsFind(root, "primary_key");
    expect(exactOnly).toBe(true);
    expect(suppressed).toBe(1);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ mode: "method", exact: true });

    const withAll = await railsFind(root, "primary_key", { all: true });
    expect(withAll.exactOnly).toBe(false);
    expect(withAll.results).toHaveLength(2);
  });

  it("parity explain --json answers every query above with its location", async () => {
    const api = structuredClone(API_MANIFEST_FIXTURE);
    const { instanceMethods } = api.packages.activerecord.classes["ActiveRecord::Base"];
    instanceMethods.push({ name: "primary_key", file: "core.rb", line: 5 });
    const tests = structuredClone(TEST_MANIFEST_FIXTURE);
    const description = "doesn't raise when a != b";
    const raises = { path: `T > ${description}`, description, file: "t.rb", line: 7 };
    tests.packages.activerecord.files.push({ file: "t.rb", testCases: [raises] });
    await writeManifests(root, tests, api);
    const schema = "test/cases/active_record_schema_test.rb:25";
    const lib = "lib/active_record";
    for (const [query, ...expected] of [
      ["primary key", schema],
      ["test_has_primary_key", schema],
      ["test_doesn't_raise_when_a_!=_b", "test/cases/t.rb:7"],
      ["save", `${lib}/persistence.rb:60`],
      ["find_by", `${lib}/querying.rb:80`],
      ["VERSION", `${lib}/version.rb:0`],
      ["unique_marker_token", `${lib}/sample.rb:2`],
      ["primary_key", `${lib}/core.rb:5`],
      ["primary_key --all", schema, `${lib}/core.rb:5`],
    ]) {
      const log = vi.spyOn(console, "log").mockImplementation(() => {});
      expect(await explain([...query.split(" "), "--json"], root)).toBe(0);
      const { results } = JSON.parse(log.mock.calls[0][0] as string) as FindOutput;
      log.mockRestore();
      const found = results.map((r) => `${r.file}:${r.line}`);
      expect(found, query).toEqual(
        expected.map((at) => `vendor/rails/v8.1.4.1/activerecord/${at}`),
      );
    }
  });
});
