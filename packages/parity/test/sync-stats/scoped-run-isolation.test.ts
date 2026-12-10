import { readFile } from "fs/promises";
import * as path from "path";
import { Base } from "@blazetrails/activerecord";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const SCOPED_LOG = path.join(import.meta.dirname, "fixtures", "logs", "scoped-148638760947.log");
const SHA = "a".repeat(40);

const SCHEMA = [
  `CREATE TABLE workflow_runs (id INTEGER PRIMARY KEY, head_sha TEXT, pr_number INTEGER)`,
  `CREATE TABLE workflow_jobs (id INTEGER PRIMARY KEY, run_id INTEGER, name TEXT, conclusion TEXT, completed_at TEXT)`,
  `CREATE TABLE raw_job_logs (job_id INTEGER PRIMARY KEY, run_id INTEGER, job_name TEXT, merge_commit_sha TEXT, pr_number INTEGER, log_output TEXT)`,
  `CREATE TABLE compare_logs (id INTEGER PRIMARY KEY, merge_commit_sha TEXT, pr_number INTEGER, step_name TEXT, log_output TEXT)`,
  `CREATE TABLE test_compare_stats (id INTEGER PRIMARY KEY, merge_commit_sha TEXT, pr_number INTEGER, package TEXT, matched INTEGER, total INTEGER, percent REAL, skipped INTEGER DEFAULT 0, files_mapped INTEGER DEFAULT 0, files_total INTEGER DEFAULT 0, misplaced INTEGER DEFAULT 0, assertion_count_mismatch INTEGER DEFAULT 0, assertion_kind_mismatch INTEGER DEFAULT 0)`,
  `CREATE TABLE api_compare_stats (id INTEGER PRIMARY KEY, merge_commit_sha TEXT, pr_number INTEGER, package TEXT, matched INTEGER, total INTEGER, percent REAL, misplaced INTEGER DEFAULT 0, missing INTEGER DEFAULT 0)`,
  `CREATE TABLE api_compare_privates_stats (id INTEGER PRIMARY KEY, merge_commit_sha TEXT, pr_number INTEGER, package TEXT, matched INTEGER, total INTEGER, percent REAL, missing INTEGER DEFAULT 0)`,
  ...["api_calls_stats", "api_call_args_stats"].map(
    (t) =>
      `CREATE TABLE ${t} (id INTEGER PRIMARY KEY, merge_commit_sha TEXT, pr_number INTEGER, package TEXT, matched INTEGER, total INTEGER, percent REAL, mismatched INTEGER DEFAULT 0)`,
  ),
  `CREATE TABLE bump_ledger_stats (id INTEGER PRIMARY KEY, merge_commit_sha TEXT, pr_number INTEGER, source TEXT, package TEXT, kind TEXT, rows INTEGER)`,
  ...(
    [
      ["compare_logs", "merge_commit_sha, step_name"],
      ["test_compare_stats", "merge_commit_sha, package"],
      ["api_compare_stats", "merge_commit_sha, package"],
      ["api_compare_privates_stats", "merge_commit_sha, package"],
      ["api_calls_stats", "merge_commit_sha, package"],
      ["api_call_args_stats", "merge_commit_sha, package"],
      ["bump_ledger_stats", "merge_commit_sha, source, package, kind"],
    ] as const
  ).map(([t, cols]) => `CREATE UNIQUE INDEX index_${t}_unique ON ${t} (${cols})`),
];

const STATS_TABLES = [
  "compare_logs",
  "test_compare_stats",
  "api_compare_stats",
  "api_compare_privates_stats",
  "api_calls_stats",
  "api_call_args_stats",
  "bump_ledger_stats",
];

/** The full run's rows for {@link SHA}: devise is in both, so a scoped upsert would overwrite it. */
const FULL_RUN_ROWS = [
  `INSERT INTO test_compare_stats (merge_commit_sha, pr_number, package, matched, total, percent) VALUES ('${SHA}', 1, 'devise', 1, 2, 50.0), ('${SHA}', 1, 'activerecord', 10, 20, 50.0)`,
  `INSERT INTO api_compare_stats (merge_commit_sha, pr_number, package, matched, total, percent) VALUES ('${SHA}', 1, 'devise', 3, 4, 75.0), ('${SHA}', 1, 'activerecord', 30, 40, 75.0)`,
  `INSERT INTO api_compare_privates_stats (merge_commit_sha, pr_number, package, matched, total, percent) VALUES ('${SHA}', 1, 'devise', 5, 6, 83.3)`,
  `INSERT INTO api_calls_stats (merge_commit_sha, pr_number, package, matched, total, percent, mismatched) VALUES ('${SHA}', 1, 'all', 100, 110, 90.9, 10)`,
  `INSERT INTO api_call_args_stats (merge_commit_sha, pr_number, package, matched, total, percent, mismatched) VALUES ('${SHA}', 1, 'all', 200, 220, 90.9, 20)`,
  `INSERT INTO bump_ledger_stats (merge_commit_sha, pr_number, source, package, kind, rows) VALUES ('${SHA}', 1, 'rails', 'activerecord', 'drift', 0)`,
  `INSERT INTO compare_logs (merge_commit_sha, pr_number, step_name, log_output) VALUES ('${SHA}', 1, 'api_compare', 'full run')`,
];

let compareStats: typeof import("../../lib/sync-stats/compare-stats.js");

async function exec(sql: string, binds: unknown[] = []): Promise<void> {
  await (await Base.leaseConnection()).execQuery(sql, "SQL", binds);
}

async function snapshot(): Promise<Record<string, string>> {
  const conn = await Base.leaseConnection();
  const out: Record<string, string> = {};
  for (const table of STATS_TABLES) {
    out[table] = JSON.stringify(
      (await conn.selectAll(`SELECT * FROM ${table} ORDER BY id`)).toArray(),
    );
  }
  return out;
}

async function seedJob(id: number, name: string, log: string): Promise<void> {
  await exec(`INSERT INTO workflow_runs (id, head_sha, pr_number) VALUES (?, ?, 2)`, [id, SHA]);
  await exec(
    `INSERT INTO workflow_jobs (id, run_id, name, conclusion, completed_at) VALUES (?, ?, ?, 'success', '2026-12-09T20:30:00Z')`,
    [id, id, name],
  );
  await exec(
    `INSERT INTO raw_job_logs (job_id, run_id, job_name, merge_commit_sha, pr_number, log_output) VALUES (?, ?, ?, ?, 2, ?)`,
    [id, id, name, SHA, log],
  );
}

beforeAll(async () => {
  await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
  compareStats = await import("../../lib/sync-stats/compare-stats.js");
});

afterAll(async () => {
  await Base.removeConnection();
});

beforeEach(async () => {
  for (const table of [...STATS_TABLES, "workflow_runs", "workflow_jobs", "raw_job_logs"]) {
    await exec(`DROP TABLE IF EXISTS ${table}`);
  }
  for (const sql of [...SCHEMA, ...FULL_RUN_ROWS]) await exec(sql);
});

describe("stats sync: a scoped run cannot touch the full-run series", () => {
  it("accepts only the full comparison job", async () => {
    for (const [id, name] of [
      "Rails API/Test Comparison",
      "Rails API/Test Comparison (scoped)",
      "Parity equivalence (advisory)",
    ].entries()) {
      await exec(`INSERT INTO workflow_jobs (id, name) VALUES (?, ?)`, [id + 1, name]);
    }
    const conn = await Base.leaseConnection();
    const rows = await conn.selectAll(
      `SELECT name FROM workflow_jobs WHERE ${compareStats.comparisonJob("name")}`,
    );
    expect(rows.toArray()).toEqual([{ name: "Rails API/Test Comparison" }]);
  });

  it("selects jobs through the predicate in both queries", async () => {
    const dir = path.join(import.meta.dirname, "../../lib/sync-stats");
    const sync = await readFile(path.join(dir, "sync.ts"), "utf-8");
    const stats = await readFile(path.join(dir, "compare-stats.ts"), "utf-8");
    expect(sync).toContain('AND ${comparisonJob("wj.name")}');
    expect(stats).toContain('WHERE ${comparisonJob("wj.name")}');
    expect(stats).toContain('AND ${comparisonJob("wj2.name")}');
    expect(`${sync}${stats}`).not.toMatch(/wj2?\.name = '/);
  });

  it("rewrites the series from the same log under the full job name", async () => {
    await seedJob(
      148638760947,
      compareStats.COMPARISON_JOB_NAME,
      await readFile(SCOPED_LOG, "utf-8"),
    );
    const before = await snapshot();
    await compareStats.syncCompareStats("reparse");
    expect(await snapshot()).not.toEqual(before);
  });

  for (const name of ["Rails API/Test Comparison (scoped)", "Parity equivalence (advisory)"]) {
    it(`leaves every full-run row byte-identical after syncing a ${name} log`, async () => {
      await seedJob(148638760947, name, await readFile(SCOPED_LOG, "utf-8"));
      const before = await snapshot();
      await compareStats.syncCompareStats("reparse");
      expect(await snapshot()).toEqual(before);
    });
  }

  for (const [flags, expected] of [
    ["--calls --package devise", 0],
    ["--calls", 1],
  ] as const) {
    it(`writes ${expected} all row(s) from a compare.ts ${flags} step`, async () => {
      await exec(`DELETE FROM api_calls_stats`);
      await exec(`DELETE FROM api_call_args_stats`);
      const log = [
        `2026-12-09T20:29:38.0000000Z ##[group]Run pnpm exec tsx packages/parity/lib/api-compare/compare.ts ${flags}`,
        "2026-12-09T20:29:40.0000000Z   Calls (advisory): 345 matched pairs checked, 0 omit a ported-method call Rails makes — see output/call-mismatches.json",
        "2026-12-09T20:29:40.1000000Z   Call args (advisory): 300 call sites compared, 2 pass different arguments — see output/call-args-mismatches.json",
        "2026-12-09T20:29:41.0000000Z ##[group]Run echo done",
        "Post job cleanup.",
      ].join("\n");
      await seedJob(1, compareStats.COMPARISON_JOB_NAME, log);
      await compareStats.syncCompareStats("reparse");
      const conn = await Base.leaseConnection();
      for (const table of ["api_calls_stats", "api_call_args_stats"]) {
        const rows = await conn.selectAll(`SELECT * FROM ${table} WHERE package = 'all'`);
        expect(rows.toArray()).toHaveLength(expected);
      }
    });
  }
});
