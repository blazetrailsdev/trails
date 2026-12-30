import { describe, it, expect } from "vitest";
import * as prettier from "prettier";
import parityConfig from "../../../../parity.config.js";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import {
  type BodyPin,
  comparePinKeys,
  manifestFiles,
  serializeShard,
} from "../../lib/api-compare/body-pins.js";
import { type LedgerRow, LEDGER_DIR, serializeLedger } from "../../lib/api-compare/bump-ledger.js";
import {
  findEmptyBaselines,
  findNonCanonicalBaselines,
  listRegisterFiles,
  isCount,
  isCounts,
  isFileCounts,
  isCountsOver,
  readPackageMarks,
  writePackageMarks,
  reportNonCanonicalBaselines,
  serializeBaseline,
} from "../../lib/api-compare/baseline-json.js";
import { ROOT_DIR } from "../../lib/api-compare/config.js";
import { BASELINE_DIRS, MARK_DIRS } from "../../lib/api-compare/lint-call-mismatches.js";

describe("serializeBaseline", () => {
  const entry = { reason: "Converged (RFC 0032) \u2014 no include? call exists to match." };

  it("writes non-ASCII literally rather than as \\uXXXX escapes", () => {
    const out = serializeBaseline([entry]);
    expect(out).toContain("\u2014");
    expect(out).not.toContain("\\u2014");
  });

  it("round-trips its own output byte-for-byte", () => {
    const once = serializeBaseline([entry]);
    expect(serializeBaseline(JSON.parse(once))).toBe(once);
  });

  it("indents with two spaces and ends in a newline", () => {
    expect(serializeBaseline([entry])).toMatch(/^\[\n {2}\{\n {4}"reason"/);
    expect(serializeBaseline([entry]).endsWith("\n")).toBe(true);
  });
});

describe("findNonCanonicalBaselines", () => {
  const entry = { reason: "an em-dash \u2014 in prose" };

  async function withFiles<T>(
    files: Record<string, string>,
    fn: (dir: string, paths: string[]) => Promise<T>,
  ): Promise<T> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "canon-baseline-"));
    const paths: string[] = [];
    for (const [name, text] of Object.entries(files)) {
      const p = path.join(dir, name);
      await fs.writeFile(p, text);
      paths.push(p);
    }
    try {
      return await fn(dir, paths);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }

  it("passes a file already written in canonical form", async () => {
    await withFiles({ "a.json": serializeBaseline([entry]) }, async (_dir, paths) => {
      expect(await findNonCanonicalBaselines(paths)).toEqual([]);
    });
  });

  it("flags a file whose non-ASCII is escaped (the churn trap)", async () => {
    // Semantically identical to the canonical form — only the bytes differ, so
    // every `--write` would silently rewrite it.
    const escaped = JSON.stringify([entry], null, 2).replace("\u2014", "\\u2014") + "\n";
    await withFiles({ "a.json": escaped }, async (_dir, paths) => {
      expect(JSON.parse(escaped)).toEqual([entry]);
      expect(await findNonCanonicalBaselines(paths)).toEqual(paths);
    });
  });

  it("flags a file missing its trailing newline", async () => {
    const raw = JSON.stringify([entry], null, 2);
    await withFiles({ "a.json": raw }, async (_dir, paths) => {
      expect(await findNonCanonicalBaselines(paths)).toEqual(paths);
    });
  });
});

describe("findEmptyBaselines", () => {
  async function withFile<T>(text: string, fn: (file: string) => Promise<T>): Promise<T> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "empty-baseline-"));
    const file = path.join(dir, "a.json");
    await fs.writeFile(file, text);
    try {
      return await fn(file);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }

  it("flags a shard holding no rows", async () => {
    await withFile(serializeBaseline([]), async (file) => {
      expect(await findEmptyBaselines([file])).toEqual([file]);
    });
  });

  it("passes a shard holding a row", async () => {
    await withFile(serializeBaseline([{ reason: "plain" }]), async (file) => {
      expect(await findEmptyBaselines([file])).toEqual([]);
    });
  });
});

describe("reportNonCanonicalBaselines", () => {
  it("reports nothing for canonical files", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "canon-report-"));
    const file = path.join(dir, "a.json");
    await fs.writeFile(file, serializeBaseline([{ reason: "plain" }]));
    try {
      expect(await reportNonCanonicalBaselines([file], "gate")).toBe(false);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

// The gate arm above only runs where a compare artifact exists; this keeps the
// committed baselines honest in any plain `vitest` run.
describe("committed api-compare baselines", () => {
  it("are all written in canonical form", async () => {
    const files = [
      ...(await listRegisterFiles(BASELINE_DIRS, parityConfig)),
      ...(await listRegisterFiles(MARK_DIRS, parityConfig)),
    ].map((f) => f.file);
    expect(await findNonCanonicalBaselines(files)).toEqual([]);
  });

  it("body-pins shards are one pin per line, in pin order", async () => {
    const files = manifestFiles();
    expect(files.length).toBeGreaterThanOrEqual(30);
    for (const file of files) {
      const text = await fs.readFile(file, "utf-8");
      expect(text, file).toBe(serializeShard(JSON.parse(text) as BodyPin[]));
    }
  });

  it("bump-ledger files are one row per line, pair rows in pin order", async () => {
    for (const source of await fs.readdir(LEDGER_DIR)) {
      const dir = path.join(LEDGER_DIR, source, "bump-ledger");
      const names = await fs.readdir(dir).catch(() => [] as string[]);
      for (const name of names) {
        if (!name.endsWith(".json") || name.endsWith(".stories.json")) continue;
        const text = await fs.readFile(path.join(dir, name), "utf-8");
        const rows = JSON.parse(text) as LedgerRow[];
        const ordered = name.endsWith(".tests.json") ? rows : [...rows].sort(comparePinKeys);
        expect(text, name).toBe(serializeLedger(ordered));
      }
      const pairs = path.join(dir, "pairs");
      for (const name of await fs.readdir(pairs).catch(() => [] as string[])) {
        const text = await fs.readFile(path.join(pairs, name), "utf-8");
        const rows = JSON.parse(text) as LedgerRow[];
        expect(text, name).toBe(serializeLedger([...rows].sort(comparePinKeys)));
        expect(new Set(rows.map((r) => `${r.package}.json`)), name).toEqual(new Set([name]));
      }
    }
  });

  // An empty shard is deleted by every reseed, so committing one makes the
  // mandatory reseed-drift check report a diff its caller did not cause.
  it("hold no empty shards", async () => {
    const files = [
      ...(await listRegisterFiles(BASELINE_DIRS, parityConfig)),
      ...(await listRegisterFiles(MARK_DIRS, parityConfig)),
    ].map((f) => f.file);
    expect(await findEmptyBaselines(files)).toEqual([]);
  });
});

describe("readPackageMarks / writePackageMarks", () => {
  const probeConfig = {
    ...parityConfig,
    marks: {
      ...parityConfig.marks,
      "packages/arel/parity": [...parityConfig.marks["packages/arel/parity"]!, "probe"],
      "packages/rack/parity": [...parityConfig.marks["packages/rack/parity"]!, "probe"],
    },
  };

  it("leaves the marks a scoped write does not name", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "package-marks-"));
    try {
      await writePackageMarks("probe", { arel: 2, rack: 1 }, probeConfig, undefined, root);
      await writePackageMarks("probe", { rack: 0 }, probeConfig, undefined, root);
      expect(await readPackageMarks("probe", isCount, probeConfig, root)).toEqual({
        arel: 2,
        rack: 0,
      });
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("retires a governed key the write no longer holds", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "package-marks-"));
    try {
      await writePackageMarks("probe", { arel: 2, rack: 1 }, probeConfig, undefined, root);
      await writePackageMarks("probe", { arel: 1 }, probeConfig, ["arel", "rack"], root);
      expect(await readPackageMarks("probe", isCount, probeConfig, root)).toEqual({ arel: 1 });
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("writes only the files whose marks change, in a form prettier leaves alone", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "package-marks-"));
    const file = (dir: string) => path.join(root, dir, "parity/probe-mark.json");
    const isStable = async (text: string) =>
      expect(await prettier.format(text, { ...style, parser: "json" })).toBe(text);
    const style = await prettier.resolveConfig(path.join(ROOT_DIR, "package.json"));
    try {
      const keys = ["abstractcontroller", "actioncontroller"];
      const marks = { arel: 2, rack: 0, [keys[0]]: 1, [keys[1]]: { total: 1, byFile: {} } };
      const config = {
        ...probeConfig,
        marks: { ...probeConfig.marks, "packages/actionpack/parity": ["probe"] },
      };
      await writePackageMarks<unknown>("probe", marks, config, undefined, root);
      await isStable(await fs.readFile(file("packages/arel"), "utf-8"));
      await isStable(await fs.readFile(file("packages/actionpack"), "utf-8"));

      const [arel, rack] = ['{ "arel": 2 }\n', '{ "rack": 0 }\n'];
      await isStable(arel);
      await fs.writeFile(file("packages/arel"), arel);
      await fs.writeFile(file("packages/rack"), rack);
      await writePackageMarks<unknown>("probe", marks, config, undefined, root);
      expect(await fs.readFile(file("packages/arel"), "utf-8")).toBe(arel);
      await writePackageMarks<unknown>("probe", { ...marks, arel: 1 }, config, undefined, root);
      expect(await fs.readFile(file("packages/rack"), "utf-8")).toBe(rack);
      const narrowed = await fs.readFile(file("packages/arel"), "utf-8");
      expect(JSON.parse(narrowed)).toEqual({ arel: 1 });
      await isStable(narrowed);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("throws on a mark held outside its package's file", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "package-marks-"));
    try {
      await writePackageMarks("probe", { arel: 2 }, probeConfig, undefined, root);
      await fs.mkdir(path.join(root, "packages/rack/parity"), { recursive: true });
      await fs.writeFile(path.join(root, "packages/rack/parity/probe-mark.json"), '{"arel":3}');
      await expect(readPackageMarks("probe", isCount, probeConfig, root)).rejects.toThrow(/arel/);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it.each([
    [isCount, { total: 0, byFile: {} }, 1],
    [isCount, -1, 0],
    [isCount, "3", 0],
    [isCounts, { rule: "3" }, { rule: 3 }],
    [isFileCounts, 3, { total: 1, byFile: { "a.ts": 1 } }],
    [isFileCounts, { total: 1 }, { total: 0, byFile: {} }],
    [isCountsOver(["uncalled"]), { uncaled: 1 }, { uncalled: 1 }],
    [isCountsOver(["allowed"], ["novel"]), { allowed: 1 }, { novel: 1 }],
  ])("refuses a row of the wrong shape: %o %o", async (isMark, wrong, right) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "package-marks-"));
    const read = () => readPackageMarks("probe", isMark as typeof isCount, probeConfig, root);
    try {
      await writePackageMarks<unknown>("probe", { arel: right }, probeConfig, undefined, root);
      expect(await read()).toEqual({ arel: right });
      await writePackageMarks<unknown>("probe", { arel: wrong }, probeConfig, undefined, root);
      await expect(read()).rejects.toThrow(
        /packages\/arel\/parity\/probe-mark\.json: probe mark arel has the wrong shape/,
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
