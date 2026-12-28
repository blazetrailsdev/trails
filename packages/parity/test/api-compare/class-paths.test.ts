import { execFileSync } from "node:child_process";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sourceDigest, sourceDigestPath } from "../../lib/api-compare/build-freshness.js";
import {
  baseRecords,
  ledgeredClassEntries,
  constantResidue,
  isReceipted,
  keptResidue,
  neededUnits,
  renderSeatBlock,
  packageArgs,
  requireTsManifest,
  runNode,
  seatedRows,
  tabledPaths,
  splitKey,
  unreceiptedExclusions,
  walkedClassPaths,
  withSeatBlock,
  writeSeatBlocks,
} from "../../lib/api-compare/class-paths.js";

const empty = { excluded: [], unwalked: [], residue: {} };
const keyed = (entries: { file: string; tsName: string; fqn: string }[]) =>
  new Map(entries.map((e) => [`${e.file}::${e.tsName}`, e.fqn]));

describe("walkedClassPaths", () => {
  it("writes each walked export not excluded, with the residue path over the derived one", async () => {
    const byKey = keyed(
      await walkedClassPaths("globalid", {
        ...empty,
        excluded: ["locator.ts::BaseLocator"],
        residue: { "locator.ts::UnscopedLocator": "GlobalID::Locator::Renamed" },
      }),
    );
    expect(byKey.has("locator.ts::BaseLocator")).toBe(false);
    expect(byKey.get("locator.ts::UnscopedLocator")).toBe("GlobalID::Locator::Renamed");
  });

  it("writes an unwalked member at its derived path", async () => {
    const byKey = keyed(
      await walkedClassPaths("globalid", { ...empty, unwalked: ["locator.ts::Locator.Inner"] }),
    );
    expect(byKey.get("locator.ts::Locator.Inner")).toBe("GlobalID::Locator::Inner");
  });

  it("raises on an unwalked member with no derived path", async () => {
    await expect(
      walkedClassPaths("mail", { ...empty, unwalked: ["encodings/7bit.ts::SevenBit"] }),
    ).rejects.toThrow("has no derived path");
  });

  it("drops a row in a file outside every entry graph", async () => {
    const byKey = keyed(
      await walkedClassPaths("globalid", { ...empty, residue: { "nowhere.ts::Nope": "Nope" } }),
    );
    expect(byKey.has("nowhere.ts::Nope")).toBe(false);
  });

  it("round-trips the record constantResidue writes", async () => {
    const entries = await walkedClassPaths("globalid", empty);
    const kept = entries.filter((e) => e.tsName !== "BaseLocator");
    const record = await constantResidue("globalid", kept);
    expect(record.excluded).toContain("locator.ts::BaseLocator");
    expect(keyed(await walkedClassPaths("globalid", record))).toEqual(keyed(kept));
  });

  it("leaves a walked export no table can seat out of excluded", async () => {
    const record = await constantResidue("activerecord", []);
    expect(record.excluded).not.toContain("test-helpers/models/topic.ts::Topic");
    expect(record.excluded).toContain(
      "relation/predicate-builder/deferred-distinct-pk-in.ts::DeferredPluck",
    );
  });
});

describe("walkedClassPaths placement", () => {
  it("writes a self-namespace module as a namespace row with no table", async () => {
    const key = "core-ext/date-and-time/calculations.ts::Calculations";
    const row = (
      await walkedClassPaths("activesupport", {
        ...empty,
        residue: { [key]: "DateAndTime::Calculations" },
      })
    ).find((e) => `${e.file}::${e.tsName}` === key);
    expect(row).toEqual({
      file: "core-ext/date-and-time/calculations.ts",
      tsName: "Calculations",
      fqn: "DateAndTime::Calculations",
      namespace: true,
    });
  });

  it("writes a lazy-dir self-namespace module into its own table", async () => {
    const key = "connection-adapters/sqlite3/quoting.ts::Quoting";
    const row = (
      await walkedClassPaths("activerecord", {
        ...empty,
        residue: { [key]: "ActiveRecord::ConnectionAdapters::SQLite3::Quoting" },
      })
    ).find((e) => `${e.file}::${e.tsName}` === key);
    expect(row).toEqual({
      file: "connection-adapters/sqlite3/quoting.ts",
      tsName: "Quoting",
      fqn: "ActiveRecord::ConnectionAdapters::SQLite3::Quoting",
      namespace: true,
      excluded: true,
      table: "constants.sqlite3-quoting.generated.ts",
    });
  });

  it("drops a row in a tsconfig-excluded directory", async () => {
    const byKey = keyed(
      await walkedClassPaths("actionview", { ...empty, residue: { "test-helpers/x.ts::X": "X" } }),
    );
    expect(byKey.has("test-helpers/x.ts::X")).toBe(false);
  });
});

describe("collectClassPaths on an excluded Ruby file", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  const collect = async (fqn: string) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "class-paths-"));
    try {
      const manifest = (key: string, name: string, file: string) =>
        JSON.stringify({
          packages: { dalli: { classes: { [key]: { name, file } }, modules: {} } },
        });
      await fs.mkdir(path.join(dir, "api-compare"));
      await fs.writeFile(
        path.join(dir, "api-compare/rails-api.json"),
        manifest(fqn, fqn.split("::").at(-1)!, "protocol/connection_manager.rb"),
      );
      await fs.writeFile(
        path.join(dir, "api-compare/ts-api.json"),
        manifest("ConnectionManager", "ConnectionManager", "protocol/connection-manager.ts"),
      );
      vi.stubEnv("PARITY_OUTPUT_DIR", dir);
      vi.resetModules();
      const { collectClassPaths } = await import("../../lib/api-compare/class-paths.js");
      return keyed((await collectClassPaths("dalli")).get("dalli")!);
    } finally {
      await fs.rm(dir, { recursive: true });
    }
  };
  const key = "protocol/connection-manager.ts::ConnectionManager";

  it("pairs a class trails ports at its mirrored path", async () => {
    const byKey = await collect("Dalli::Protocol::ConnectionManager");
    expect(byKey.get(key)).toBe("Dalli::Protocol::ConnectionManager");
  });

  it("skips a class trails does not port there", async () => {
    expect((await collect("Dalli::Connection::Manager")).has(key)).toBe(false);
  });
});

describe("splitKey", () => {
  it("splits at the last separator", () => {
    expect(splitKey("a/b.ts::Owner.Inner")).toEqual(["a/b.ts", "Owner.Inner"]);
    expect(() => splitKey("nokey")).toThrow("is not a file::name key");
  });
});

describe("isReceipted", () => {
  const receipted = (tag: string) => `/**\n * Docs.\n * ${tag}\n */\nexport class Foo {}\n`;

  it("accepts the two receipt shapes on the class's own JSDoc", () => {
    expect(isReceipted(receipted("@noRailsEquivalent PERMANENT"), "Foo")).toBe(true);
    expect(isReceipted(receipted("@noRailsEquivalent CONVERGEABLE some-story"), "Foo")).toBe(true);
    expect(
      isReceipted(`/** @noRailsEquivalent PERMANENT */\nexport default class Foo {}`, "Foo"),
    ).toBe(true);
  });

  it("accepts a receipt on an exported const module", () => {
    expect(
      isReceipted(`/** @noRailsEquivalent PERMANENT */\nexport const Foo = {};\n`, "Foo"),
    ).toBe(true);
    expect(
      isReceipted(
        `/** @noRailsEquivalent PERMANENT */\nexport const Foo = { a: 1 } as const;`,
        "Foo",
      ),
    ).toBe(true);
    expect(
      isReceipted(
        `/** @noRailsEquivalent PERMANENT */\nexport const Bar = {};\nexport const Foo = {};`,
        "Foo",
      ),
    ).toBe(false);
  });

  it("refuses a bare tag, prose, a detached JSDoc, or another class's receipt", () => {
    expect(isReceipted(receipted("@noRailsEquivalent"), "Foo")).toBe(false);
    expect(isReceipted(receipted("has no @noRailsEquivalent receipt"), "Foo")).toBe(false);
    expect(
      isReceipted(`/** @noRailsEquivalent PERMANENT */\n// note\nexport class Foo {}`, "Foo"),
    ).toBe(false);
    expect(
      isReceipted(
        `/** @noRailsEquivalent PERMANENT */\nexport class Bar {}\nexport class Foo {}`,
        "Foo",
      ),
    ).toBe(false);
  });
});

describe("unreceiptedExclusions", () => {
  const record = { ...empty, excluded: ["locator.ts::BaseLocator", "locator.ts::Locator"] };

  it("reds a key new to excluded with no receipt", async () => {
    const base = { ...empty, excluded: ["locator.ts::Locator"] };
    expect(await unreceiptedExclusions("globalid", record, base)).toEqual([
      "locator.ts::BaseLocator",
    ]);
  });

  it("starts a package with no base record from an empty list", async () => {
    expect(await unreceiptedExclusions("globalid", record, undefined)).toEqual(record.excluded);
  });

  it("keeps a base key moved by a token rename", async () => {
    const key = "generators/trails/app/app-generator.ts::AppGenerator";
    const base = {
      ...empty,
      excluded: ["generators/rails/app/app-generator.ts::AppGenerator"],
    };
    expect(await unreceiptedExclusions("trailties", { ...empty, excluded: [key] }, base)).toEqual(
      [],
    );
  });

  it("credits a package's MRI core class without a receipt", async () => {
    expect(
      await unreceiptedExclusions("date", { ...empty, excluded: ["time.ts::Time"] }, undefined),
    ).toEqual([]);
  });

  it("exempts no key when the base record has none", async () => {
    expect(await unreceiptedExclusions("globalid", record, empty)).toEqual([
      "locator.ts::BaseLocator",
      "locator.ts::Locator",
    ]);
  });
});

describe("baseRecords", () => {
  const CENTRAL = "packages/parity/lib/api-compare/constant-residue.json";
  const forkOf = async (files: Record<string, unknown>) => {
    const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "base-records-"));
    dirs.push(cwd);
    for (const [file, json] of Object.entries(files)) {
      await fs.mkdir(path.dirname(path.join(cwd, file)), { recursive: true });
      await fs.writeFile(path.join(cwd, file), JSON.stringify(json));
    }
    const git = (...args: string[]) =>
      execFileSync("git", ["-c", "user.name=x", "-c", "user.email=x@example.invalid", ...args], {
        cwd,
        encoding: "utf8",
      }).trim();
    git("init", "--quiet");
    git("add", "--all");
    git("commit", "--quiet", "--no-gpg-sign", "--allow-empty", "--message", "fork");
    return { cwd, fork: git("rev-parse", "HEAD") };
  };
  const dirs: string[] = [];
  afterEach(async () => {
    for (const dir of dirs.splice(0)) await fs.rm(dir, { recursive: true });
  });
  const holding = (key: string) => ({ ...empty, excluded: [key] });

  it("reads the record in each package's own directory", async () => {
    const { cwd, fork } = await forkOf({
      "packages/globalid/parity/constant-residue.json": holding("a.ts::A"),
      "examples/chat/packages/kredis/parity/constant-residue.json": holding("b.ts::B"),
    });
    expect(await baseRecords(fork, ["globalid", "kredis"], cwd)).toEqual(
      new Map([
        ["globalid", holding("a.ts::A")],
        ["kredis", holding("b.ts::B")],
      ]),
    );
  });

  it("falls back to the package's key in the central record of an older fork point", async () => {
    const { cwd, fork } = await forkOf({ [CENTRAL]: { globalid: holding("locator.ts::Locator") } });
    const base = (await baseRecords(fork, ["globalid"], cwd)).get("globalid");
    const record = { ...empty, excluded: ["locator.ts::BaseLocator", "locator.ts::Locator"] };
    expect(await unreceiptedExclusions("globalid", record, base)).toEqual([
      "locator.ts::BaseLocator",
    ]);
  });

  it("holds none for a package new since the fork point, with or without the central record", async () => {
    for (const files of [{ [CENTRAL]: { mail: empty } }, { "packages/mail/package.json": {} }]) {
      const { cwd, fork } = await forkOf(files);
      expect((await baseRecords(fork, ["globalid"], cwd)).has("globalid")).toBe(false);
    }
  });

  it("raises on a fork point git cannot read", async () => {
    const { cwd } = await forkOf({});
    await expect(baseRecords("0".repeat(40), ["globalid"], cwd)).rejects.toThrow("ls-tree");
  });
});

describe("seat blocks", () => {
  const marker = 'import { defineConstants } from "@blazetrails/ruby-compat/classpath";';

  it("reads a dotted row through its head binding and a namespace row through the self-import", () => {
    const source = 'import * as DateAndTimeCalculations from "./calculations.js";\n';
    const block = renderSeatBlock(
      [
        { file: "calculations.ts", tsName: "Configurable.ClassMethods", fqn: "A::ClassMethods" },
        { file: "calculations.ts", tsName: "Calculations", fqn: "A", namespace: true },
      ],
      source,
      "calculations.ts",
    );
    expect(block).toContain('[() => Configurable, "ClassMethods", "A::ClassMethods"],');
    expect(block).toContain('[() => DateAndTimeCalculations, null, "A"],');
  });

  it("raises on a namespace row with no self-import", () => {
    expect(() =>
      renderSeatBlock([{ file: "x.ts", tsName: "X", fqn: "X", namespace: true }], "", "x.ts"),
    ).toThrow(/no self-import/);
  });

  it("replaces an existing block and removes one with no rows left", () => {
    const body = "export class A {}\n";
    const once = withSeatBlock(body, `${marker}\nold();\n`);
    expect(withSeatBlock(once, `${marker}\nnew();\n`)).toBe(`${body}\n${marker}\nnew();\n`);
    expect(withSeatBlock(once, "")).toBe(body);
  });

  it("reports an orphaned block under check", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "seat-blocks-"));
    await fs.writeFile(
      path.join(dir, "a.ts"),
      `export class A {}\n\n${marker}\ndefineConstants([]);\n`,
    );
    try {
      const stale: string[] = [];
      await writeSeatBlocks(dir, [], true, stale);
      expect(stale).toHaveLength(1);
    } finally {
      await fs.rm(dir, { recursive: true });
    }
  });

  it("moves a zero-import module's row to its namespace importer", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "seat-rows-"));
    await fs.mkdir(path.join(dir, "deps"));
    await fs.writeFile(path.join(dir, "deps/autoload.ts"), "export const Autoload = {};\n");
    await fs.writeFile(
      path.join(dir, "deps.ts"),
      'import * as AutoloadMod from "./deps/autoload.js";\n',
    );
    try {
      const rows = await seatedRows(
        dir,
        [{ file: "deps/autoload.ts", tsName: "Autoload", fqn: "A::Autoload" }],
        ["deps/autoload.ts"],
      );
      expect(rows).toEqual([
        {
          file: "deps.ts",
          tsName: "AutoloadMod.Autoload",
          fqn: "A::Autoload",
          from: "deps/autoload.ts",
        },
      ]);
    } finally {
      await fs.rm(dir, { recursive: true });
    }
  });

  it("raises on a zero-import module with no namespace importer", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "seat-rows-"));
    await fs.writeFile(path.join(dir, "autoload.ts"), "export const Autoload = {};\n");
    try {
      await expect(
        seatedRows(
          dir,
          [{ file: "autoload.ts", tsName: "Autoload", fqn: "A::Autoload" }],
          ["autoload.ts"],
        ),
      ).rejects.toThrow(/has no namespace importer to seat it/);
    } finally {
      await fs.rm(dir, { recursive: true });
    }
  });
});

describe("ledgeredClassEntries", () => {
  const azure = { file: "service/azure.ts", tsName: "AzureStorageService", fqn: "" };
  const seated = { file: "service.ts", tsName: "Service.Disk", fqn: "", from: "service/disk.ts" };
  const other = { file: "service/s3.ts", tsName: "S3Service", fqn: "" };

  it("holds a walked class a constant row names, by the module it lives in", () => {
    const held = new Set(["service/azure.ts::AzureStorageService", "service/disk.ts::Disk"]);
    expect(ledgeredClassEntries(held, [], [azure, seated, other])).toEqual([azure, seated]);
  });

  it("leaves a class the manifest already pairs", () => {
    const held = new Set(["service/azure.ts::AzureStorageService"]);
    expect(ledgeredClassEntries(held, [{ ...azure }], [azure])).toEqual([]);
  });
});

describe("keptResidue", () => {
  it("kept survives when the base record already excludes the key", async () => {
    const key = "explain-subscriber.ts::ExplainSubscriber";
    const kept = await keptResidue(
      [key],
      { [key]: "ActiveRecord::ExplainSubscriber" },
      new Map(),
      new Set([key]),
      { [key]: "ActiveRecord::ExplainSubscriber" },
      async () => true,
    );
    expect(kept).toEqual({ [key]: "ActiveRecord::ExplainSubscriber" });
    expect(
      await keptResidue(
        [key],
        { [key]: "Other::Name" },
        new Map(),
        new Set([key]),
        {},
        async () => true,
      ),
    ).toEqual({});
  });

  it("takes a new receipted key from the base tables only when the base did not exclude it", async () => {
    const key = "a.ts::A";
    const basePaths = new Map([[key, "X::A"]]);
    expect(await keptResidue([key], {}, basePaths, new Set(), {}, async () => true)).toEqual({
      [key]: "X::A",
    });
    expect(await keptResidue([key], {}, basePaths, new Set([key]), {}, async () => true)).toEqual(
      {},
    );
    expect(await keptResidue([key], {}, basePaths, new Set(), {}, async () => false)).toEqual({});
  });
});

describe("neededUnits", () => {
  it("asks a manifest for every compared unit of the directory, named by a unit or by itself", () => {
    expect([...neededUnits("activerecord")].sort()).toEqual([
      "activerecord",
      "activerecord-test-support",
    ]);
    expect([...neededUnits("loofah")].sort()).toEqual(["loofah", "rails-html-sanitizer"]);
    expect(neededUnits("thor")).toEqual(["thor"]);
    expect(neededUnits("ruby-compat")).toEqual(["racc"]);
    expect(neededUnits("turbo")).toEqual(["turbo-rails"]);
  });
});

describe("runNode", () => {
  it("answers the child's stdout, past the process limit", async () => {
    const runs = Array.from({ length: os.availableParallelism() + 2 }, (_, i) =>
      runNode(["-e", `console.log(${i})`], { cwd: process.cwd() }),
    );
    const outs = await Promise.all(runs);
    expect(outs.map((o) => o.stdout.trim())).toEqual(runs.map((_, i) => String(i)));
  });

  it("rejects a child that cannot start, and keeps the others", async () => {
    const cwd = process.cwd();
    const huge = runNode(["-e", `/*${"x".repeat(1 << 23)}*/`], { cwd });
    const other = runNode(["-e", "console.log('alive')"], { cwd });
    await expect(huge).rejects.toMatchObject({ stderr: expect.stringContaining("E2BIG") });
    expect((await other).stdout).toBe("alive\n");
  });

  it("rejects a failed child with its own stdout and stderr", async () => {
    const script = "console.log('out'); console.error('err'); process.exitCode = 3;";
    await expect(runNode(["-e", script], { cwd: process.cwd() })).rejects.toMatchObject({
      stdout: "out\n",
      stderr: "err\n",
    });
  });
});

describe("tabledPaths", () => {
  it("names each tabled path and the modules enclosing it", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "tabled-paths-"));
    try {
      await fs.writeFile(
        path.join(dir, "constants.generated.ts"),
        `defineConstants([[() => m0, "Mapper", "ActionDispatch::Routing::Mapper"]]);\n`,
      );
      await fs.writeFile(path.join(dir, "other.ts"), `const a = "Not::Read";\n`);
      expect([...(await tabledPaths(dir))]).toEqual([
        "ActionDispatch",
        "ActionDispatch::Routing",
        "ActionDispatch::Routing::Mapper",
      ]);
      expect((await tabledPaths(path.join(dir, "absent"))).size).toBe(0);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

describe("packageArgs", () => {
  it("reads every --package, and one run over everything for none", () => {
    expect(packageArgs(["--package", "activejob", "--package", "warden"])).toEqual([
      "activejob",
      "warden",
    ]);
    expect(packageArgs(["--check"])).toEqual([undefined]);
  });
});

describe("requireTsManifest", () => {
  const seated = async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "ts-manifest-"));
    const srcDir = path.join(root, "packages/solid-queue/lib");
    await fs.mkdir(srcDir, { recursive: true });
    await fs.writeFile(path.join(srcDir, "job.ts"), "export class Job {}\n");
    const manifest = path.join(root, "ts-api.json");
    await fs.writeFile(manifest, "{}\n");
    const roots = [{ dir: "solid-queue", srcDir, distDir: "", configPath: "" }];
    await fs.writeFile(sourceDigestPath(manifest), `${await sourceDigest(roots)}\n`);
    const later = async (file: string, text: string) => {
      await fs.writeFile(path.join(srcDir, file), text);
      const at = new Date(Date.now() + 60_000);
      await fs.utimes(path.join(srcDir, file), at, at);
    };
    return { root, manifest, roots, later };
  };

  it("refuses a manifest extracted before a module was merged, naming the command", async () => {
    const { root, manifest, roots, later } = await seated();
    await expect(requireTsManifest(manifest, roots)).resolves.toBeUndefined();
    await later("batch.ts", "export class Batch {}\n");
    await expect(requireTsManifest(manifest, roots)).rejects.toThrow(
      /ts-api\.json is stale: run `pnpm parity:api`/,
    );
    await fs.rm(root, { recursive: true });
  });

  it("accepts it after a write of the generated tables, and not after a source edit", async () => {
    const { root, manifest, roots, later } = await seated();
    await later("constants.generated.ts", "export {};\n");
    await later("constants.engine.generated.ts", "export {};\n");
    await expect(requireTsManifest(manifest, roots)).resolves.toBeUndefined();
    await later("job.ts", "export class Job { perform() {} }\n");
    await expect(requireTsManifest(manifest, roots)).rejects.toThrow(/stale/);
    await fs.rm(root, { recursive: true });
  });
});
