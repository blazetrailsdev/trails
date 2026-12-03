import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export const DEFAULT_DB =
  process.env.COMPAT_FUZZ_DB ?? join(homedir(), ".trails", "compat-fuzz.db");

export function openDb(path = DEFAULT_DB): DatabaseSync {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS runs (
      id INTEGER PRIMARY KEY,
      started_at TEXT NOT NULL,
      spec TEXT NOT NULL,
      spec_file TEXT NOT NULL,
      seed INTEGER NOT NULL,
      cases INTEGER NOT NULL,
      matches INTEGER NOT NULL,
      mismatches INTEGER NOT NULL,
      ts_ns_per_op REAL,
      rb_ns_per_op REAL,
      perf_iterations INTEGER NOT NULL,
      git_sha TEXT,
      git_branch TEXT,
      git_dirty INTEGER,
      node_version TEXT NOT NULL,
      ruby_version TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS runs_spec ON runs (spec, started_at);
    CREATE TABLE IF NOT EXISTS cases (
      run_id INTEGER NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
      idx INTEGER NOT NULL,
      status TEXT NOT NULL,
      input TEXT NOT NULL,
      ts_inspect TEXT,
      rb_inspect TEXT,
      ts_wire TEXT,
      rb_wire TEXT,
      ts_error TEXT,
      rb_error TEXT,
      PRIMARY KEY (run_id, idx)
    );
    CREATE INDEX IF NOT EXISTS cases_status ON cases (status);
  `);
  return db;
}
