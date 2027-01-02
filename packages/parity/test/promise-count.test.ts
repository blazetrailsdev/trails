import parityConfig from "../../../parity.config.js";
import { isCounts, readPackageMarks } from "../lib/api-compare/baseline-json.js";
import { execFile } from "child_process";
import { ESLint } from "eslint";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { promisify } from "util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  MARK_GATE,
  packageMajor,
  ruleMajor,
  RULES,
  changedScope,
  changesEveryPackage,
  exceedances,
  isScoped,
  lintBatches,
  lintJobs,
  measureCached,
  packageKeys,
  packageOf,
  raisedMarks,
  tally,
  tightened,
  unparsed,
} from "../lib/promise-count.js";
import { ROOT_DIR } from "../lib/root.js";

const [FLOAT, CTOR, SWALLOW, MAYBE, MISUSED] = RULES;

describe("promise-count gate", () => {
  it("keys a file by its package", () => {
    expect(packageOf("packages/rack/lib/a.ts")).toBe("rack");
    expect(packageOf("scripts/ci/a.ts")).toBe("scripts");
    expect(packageOf("eslint/a.mjs")).toBeNull();
  });

  it("tallies the gated rules only", () => {
    const counts = tally([
      { file: "packages/rack/lib/a.ts", ruleIds: [FLOAT, FLOAT, "other", null] },
      { file: "packages/rake/lib/b.ts", ruleIds: [CTOR, SWALLOW, MAYBE, MISUSED] },
    ]);
    expect(counts).toEqual({
      [FLOAT]: { rack: 2 },
      [CTOR]: { rake: 1 },
      [SWALLOW]: { rake: 1 },
      [MAYBE]: { rake: 1 },
      [MISUSED]: { rake: 1 },
    });
  });

  it("names the file and message of a fatal parse error, and passes a parsed file", async () => {
    const eslint = new ESLint({ overrideConfigFile: true });
    const lint = async (code: string) =>
      (await eslint.lintText(code)).map((r) => ({ file: "packages/rack/lib/a.ts", ...r }));
    expect(unparsed(await lint("const = ;"))).toEqual([
      expect.stringMatching(/^packages\/rack\/lib\/a\.ts:1 .*Parsing error/),
    ]);
    expect(unparsed(await lint("let a;"))).toEqual([]);
  });

  it("passes at the mark and fails one over, holding an unmarked package at 0", () => {
    const mark = { [FLOAT]: { rack: 2 }, [CTOR]: {} };
    expect(exceedances(mark, { [FLOAT]: { rack: 2 }, [CTOR]: {} })).toEqual([]);
    expect(exceedances(mark, { [FLOAT]: { rack: 3 }, [CTOR]: {} })).toHaveLength(1);
    expect(exceedances(mark, { [FLOAT]: {}, [CTOR]: { rake: 1 } })).toHaveLength(1);
  });

  it("tightens a linted package down and never up", () => {
    const mark = {
      [FLOAT]: { rack: 2, rake: 5 },
      [CTOR]: { rake: 1 },
      [SWALLOW]: {},
      [MAYBE]: {},
      [MISUSED]: {},
    };
    const current = { [FLOAT]: { rack: 9, rake: 3 }, [CTOR]: {}, [SWALLOW]: {}, [MAYBE]: {} };
    expect(tightened(mark, current, ["rack", "rake"])).toEqual({
      [FLOAT]: { rack: 2, rake: 3 },
      [CTOR]: {},
      [SWALLOW]: {},
      [MAYBE]: {},
      [MISUSED]: {},
    });
    expect(tightened(mark, current, ["rack"])).toEqual(mark);
  });

  it("fails a mark raised above the base, an unmarked base package counting 0", () => {
    const base = { [FLOAT]: { rack: 2 }, [CTOR]: {} };
    expect(raisedMarks(base, { [FLOAT]: { rack: 1 }, [CTOR]: {} })).toEqual([]);
    expect(raisedMarks(base, { [FLOAT]: { rack: 3 }, [CTOR]: {} })).toHaveLength(1);
    expect(raisedMarks(base, { [FLOAT]: { rack: 2 }, [CTOR]: { rake: 1 } })).toHaveLength(1);
    expect(raisedMarks(base, { [FLOAT]: { rack: 2 }, [CTOR]: {}, [SWALLOW]: { rack: 4 } })).toEqual(
      [],
    );
  });

  it("re-measures every package when a rule, the config or a root tsconfig changes", () => {
    for (const file of [
      "packages/parity/eslint/constructor-creates-no-promise.mjs",
      "eslint.config.mjs",
      "packages/parity/lib/promise-count.ts",
      "parity/promise-count-mark.json",
      "tsconfig.json",
      "tsconfig.base.json",
      "pnpm-lock.yaml",
    ]) {
      expect(changesEveryPackage(file), file).toBe(true);
    }
    for (const file of [
      "packages/rack/lib/a.ts",
      "packages/rack/parity/promise-count-mark.json",
      "packages/rack/tsconfig.json",
      "packages/rack/tsconfig.test.json",
    ]) {
      expect(changesEveryPackage(file), file).toBe(false);
    }
  });

  it("commits a mark for each gated rule", async () => {
    const mark = ruleMajor(await readPackageMarks(MARK_GATE, isCounts, parityConfig));
    expect(Object.keys(mark).sort()).toEqual([...RULES].sort());
    for (const row of Object.values(await readPackageMarks(MARK_GATE, isCounts, parityConfig)))
      expect(Object.keys(row).every((rule) => (RULES as readonly string[]).includes(rule))).toBe(
        true,
      );
  });

  it("reads and writes the mark package-major", () => {
    const mark = ruleMajor({ a: { [RULES[0]]: 2 }, b: { [RULES[1]]: 1 } });
    expect(mark[RULES[0]]).toEqual({ a: 2 });
    expect(mark[RULES[2]]).toEqual({});
    expect(packageMajor(mark)).toEqual({ a: { [RULES[0]]: 2 }, b: { [RULES[1]]: 1 } });
  });

  it("lints parity configs and assertion receipts in their own program, and every other file through the project service", async () => {
    const eslint = new ESLint({ cwd: ROOT_DIR });
    const parserOptions = async (file: string) =>
      (await eslint.calculateConfigForFile(path.join(ROOT_DIR, file)))?.languageOptions
        ?.parserOptions;
    for (const file of ["parity.config.ts", "parity/assertion-receipts.ts"])
      expect(await parserOptions(`packages/activerecord/${file}`)).toMatchObject({
        projectService: false,
        project: "eslint/tsconfig.parity-config.json",
      });
    for (const file of ["packages/activerecord/lib/base.ts", "packages/msgpack/parity/corpus.ts"])
      expect(await parserOptions(file)).toMatchObject({ projectService: true });
  });

  it("is scoped only when no argument picks the packages", () => {
    expect(isScoped([])).toBe(true);
    for (const args of [["--all"], ["--tighten"], ["thor"], ["--only", "thor"], ["--changed", "x"]])
      expect(isScoped(args)).toBe(false);
  });

  it("scopes a change to the packages that hold it, and a main tsconfig to their dependents too", () => {
    const all = ["rack", "scripts", "thor", "warden"];
    const closureOf = (pkg: string) => (pkg === "warden" ? ["warden", "rack"] : [pkg]);
    const packages = (...files: string[]) => changedScope(files, all, closureOf).packages;
    expect(packages("packages/thor/lib/a.ts", "packages/gone/lib/a.ts", "scripts/a.ts")).toEqual([
      "scripts",
      "thor",
    ]);
    expect(packages("packages/rack/lib/a.ts")).toEqual(["rack"]);
    expect(packages("packages/rack/parity/promise-count-mark.json")).toEqual(["rack"]);
    expect(packages("packages/rack/tsconfig.test.json")).toEqual(["rack"]);
    expect(packages("packages/rack/test/fixtures/app/tsconfig.json")).toEqual(["rack"]);
    expect(packages("packages/rack/tsconfig.json")).toEqual(["rack", "scripts", "warden"]);
    expect(changedScope(["packages/thor/lib/a.ts", "eslint.config.mjs"], all, closureOf)).toEqual({
      packages: ["thor"],
      widening: ["eslint.config.mjs"],
    });
  });

  it("bounds the pool by the cores and the free memory", () => {
    const gb = 2 ** 30;
    expect(lintJobs(24, 45 * gb)).toBe(8);
    expect(lintJobs(24, 16 * gb)).toBe(2);
    expect(lintJobs(24, 2 * gb)).toBe(1);
    expect(lintJobs(4, 14 * gb)).toBe(2);
  });

  it("lints a large package alone and the others together", () => {
    const small = Array.from({ length: 9 }, (_, i) => `s${i}`);
    const files = new Map([
      ["big", 1500],
      ["mid", 890],
      ...small.map((pkg): [string, number] => [pkg, 10]),
    ]);
    expect(lintBatches([...small, "mid", "big"], files)).toEqual([
      ["big"],
      ["mid", "s0"],
      small.slice(1),
    ]);
  });
});

describe("promise-count cache", () => {
  const files: Record<string, string> = {
    "pnpm-lock.yaml": "lock",
    "eslint.config.mjs": "export default [];",
    "tsconfig.json": "{}",
    "packages/a/package.json": JSON.stringify({ name: "@blazetrails/a" }),
    "packages/a/tsconfig.json": "{}",
    "packages/a/lib/index.ts": "export function a(): void {}",
    "packages/a/test/a.test.ts": "a();",
    "packages/a/test/support/helper.ts": "export {};",
    "packages/a/parity/promise-count-mark.json": "{}",
    "packages/b/package.json": JSON.stringify({
      name: "@blazetrails/b",
      dependencies: { "@blazetrails/a": "workspace:*" },
    }),
    "packages/b/lib/index.ts": "a();",
    "packages/c/package.json": JSON.stringify({
      name: "@blazetrails/c",
      devDependencies: { "@blazetrails/b": "workspace:*" },
    }),
    "packages/c/test/c.test.ts": 'import "../../a/test/support/helper.js";',
    "packages/d/package.json": JSON.stringify({ name: "@blazetrails/d" }),
    "packages/d/lib/index.ts": "export {};",
    "scripts/x.ts": "export {};",
  };
  const all = ["a", "b", "c", "d", "scripts"];
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "promise-count-"));
    for (const [file, text] of Object.entries(files)) await write(file, text);
    await promisify(execFile)("git", ["init", "-q"], { cwd: root });
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  async function write(file: string, text: string): Promise<void> {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await fs.writeFile(path.join(root, file), text);
  }

  async function rekeyed(file: string): Promise<string[]> {
    const before = await packageKeys(all, root);
    await write(file, `${files[file] ?? ""} `);
    const after = await packageKeys(all, root);
    return all.filter((pkg) => before.get(pkg) !== after.get(pkg));
  }

  it("keys a package by its own files and its transitive dependencies' sources", async () => {
    expect(await rekeyed("packages/a/lib/index.ts")).toEqual(["a", "b", "c", "scripts"]);
    expect(await rekeyed("packages/a/tsconfig.json")).toEqual(["a", "b", "c", "scripts"]);
    expect(await rekeyed("packages/d/lib/index.ts")).toEqual(["d", "scripts"]);
    expect(await rekeyed("packages/b/lib/added.ts")).toEqual(["b", "c", "scripts"]);
    expect(await rekeyed("scripts/x.ts")).toEqual(["scripts"]);
    expect(await rekeyed("vitest.config.ts")).toEqual(["scripts"]);
  });

  it("keys a dependency's test directory only where an import names it", async () => {
    expect(await rekeyed("packages/a/test/support/helper.ts")).toEqual(["a", "c", "scripts"]);
  });

  it("keys every package by the lockfile, the config, the rules and the root tsconfig", async () => {
    for (const file of [
      "pnpm-lock.yaml",
      "eslint.config.mjs",
      "tsconfig.json",
      "packages/parity/eslint/no-swallowed-rejection.mjs",
    ])
      expect(await rekeyed(file), file).toEqual(all);
    expect(await rekeyed("packages/a/parity/promise-count-mark.json")).toEqual([]);
  });

  it("serves the counts a cold run gives and lints only what a dependency's change misses", async () => {
    const cache = path.join(root, ".cache");
    const linted: string[][] = [];
    const lint = async (packages: string[]) => {
      linted.push(packages);
      return ruleMajor(Object.fromEntries(packages.map((pkg) => [pkg, { [FLOAT]: pkg.length }])));
    };
    const cold = await measureCached(all, null, lint, root);
    expect(cold.served).toBe(0);
    expect(await measureCached(all, cache, lint, root)).toEqual(cold);
    expect(await measureCached(all, cache, lint, root)).toEqual({ ...cold, served: all.length });
    await write("packages/b/lib/index.ts", "void a();");
    expect(await measureCached(all, cache, lint, root)).toEqual({ ...cold, served: 2 });
    expect(linted).toEqual([all, all, [], ["b", "c", "scripts"]]);
  });
});
