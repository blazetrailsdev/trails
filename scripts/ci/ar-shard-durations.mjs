#!/usr/bin/env node
// Rebuilds scripts/ci/ar-shard-durations.json, the per-file timings
// scripts/ci/duration-sequencer.ts balances the AR adapter shards with.
//
//   node scripts/ci/ar-shard-durations.mjs <run-id>...
//   node scripts/ci/ar-shard-durations.mjs --latest <n>
//
// Each <run-id> is a green `CI` run on main that ran every lane; `--latest <n>`
// takes, per lane, the n most recent main runs (a green push, or any completed
// nightly or sweep) whose legs of that lane all passed, newest first. MariaDB runs on the
// nightly and the sweep only, not on a push, so its runs differ from the
// others'. A table holds only the files the newest run reports,
// so a deleted or renamed file drops out. A file's time is the
// median of its timed samples, so one slow hosted runner (about ±25% between
// jobs, trails#10272) does not skew it. Every leg of the SQLite, PostgreSQL,
// MariaDB and numbered Trailties lanes is read, so each table covers every
// file once.
// A file vitest reports with no time (a skipped file) is recorded as 0, and
// a 0 sample counts only when every sample is 0; the sequencer adds its
// per-file overhead to every file either way.
import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

const run = promisify(execFile);
const OUT = new URL("./ar-shard-durations.json", import.meta.url);
const LANES = {
  sqlite3: /^Active Record SQLite Tests \(\d+\)$/,
  postgresql: /^Active Record PostgreSQL Tests \(\d+\)$/,
  mysql2: /^Active Record MariaDB Tests \(\d+\)$/,
  trailties: /^Trailties Tests \(\d+\)$/,
};
// ` ✓  activerecord  packages/activerecord/test/cases/finder.test.ts (261 tests | 1 skipped) 9387ms`
const FILE_LINE =
  /^\S+Z +[✓❯×↓] +\S+ +(packages\/\S+\.test\.ts) \([^)]*\)(?: (\d+(?:\.\d+)?)(ms|s))?\s*$/;

async function gh(args, attempt = 1) {
  try {
    const { stdout } = await run("gh", args, { maxBuffer: 512 * 1024 * 1024 });
    return stdout;
  } catch (error) {
    if (attempt >= 6 || !/HTTP (5\d\d|429)/.test(error.stderr ?? "")) throw error;
    await sleep(2 ** attempt * 5000);
    return gh(args, attempt + 1);
  }
}

const args = process.argv.slice(2);
const runs = [];
const greenLanes = (jobs) =>
  Object.keys(LANES).filter((adapter) => {
    const legs = jobs.filter((job) => LANES[adapter].test(job.name));
    return legs.length > 0 && legs.every((leg) => leg.conclusion === "success");
  });
if (args[0] === "--latest") {
  const n = Number(args[1]);
  if (!(n > 0)) throw new Error("--latest takes a positive count");
  const list = async (event, status, limit) =>
    JSON.parse(
      await gh(
        ["run", "list", "-w", "ci.yml", "-b", "main", "-e", event, "-s", status].concat([
          "-L",
          String(limit),
          "--json",
          "databaseId,createdAt",
        ]),
      ),
    );
  // A scheduled run is the only MariaDB source, and one red lane fails the
  // whole run, so its green legs are read from completed runs, not green ones.
  const candidates = [
    ...(await list("push", "success", 200)),
    ...(await list("schedule", "completed", 60)),
  ].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const count = Object.fromEntries(Object.keys(LANES).map((adapter) => [adapter, 0]));
  for (const { databaseId } of candidates) {
    const { jobs } = JSON.parse(await gh(["run", "view", String(databaseId), "--json", "jobs"]));
    const wanted = greenLanes(jobs).filter((adapter) => count[adapter] < n);
    for (const adapter of wanted) count[adapter]++;
    if (wanted.length > 0) runs.push([String(databaseId), jobs, wanted]);
    if (Object.values(count).every((c) => c === n)) break;
  }
  const short = Object.entries(count).filter(([, c]) => c < n);
  if (short.length > 0)
    throw new Error(
      `of the last 200 green pushes and 60 scheduled runs on main, too few ran: ${short.map(([a, c]) => `${a} (${c})`).join(", ")}`,
    );
} else {
  for (const runId of args) {
    const { jobs } = JSON.parse(await gh(["run", "view", runId, "--json", "jobs"]));
    runs.push([runId, jobs, Object.keys(LANES)]);
  }
}
if (runs.length === 0) {
  console.error("usage: node scripts/ci/ar-shard-durations.mjs <run-id>... | --latest <n>");
  process.exit(2);
}

const median = (xs) => {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
};

const samples = {};
const newest = {};
for (const [runId, jobs, adapters] of runs) {
  for (const [adapter, table] of Object.entries(await readRun(runId, jobs, adapters))) {
    samples[adapter] ??= {};
    newest[adapter] ??= new Set(Object.keys(table));
    for (const [file, ms] of Object.entries(table)) (samples[adapter][file] ??= []).push(ms);
  }
}
const out = {};
for (const adapter of Object.keys(LANES)) {
  const table = Object.fromEntries(
    Object.entries(samples[adapter])
      .filter(([file]) => newest[adapter].has(file))
      .map(([file, times]) => {
        const timed = times.filter((ms) => ms > 0);
        return [file, timed.length > 0 ? median(timed) : 0];
      }),
  );
  out[adapter] = Object.fromEntries(Object.entries(table).sort(([a], [b]) => (a < b ? -1 : 1)));
  const from = runs.filter(([, , adapters]) => adapters.includes(adapter)).length;
  console.log(`${adapter}: ${Object.keys(table).length} files from ${from} runs`);
}

async function readRun(runId, jobs, adapters) {
  const tables = {};
  for (const adapter of adapters) {
    const pattern = LANES[adapter];
    const legs = jobs.filter((job) => pattern.test(job.name));
    if (legs.length === 0) throw new Error(`run ${runId} has no ${adapter} legs`);
    const table = {};
    for (const leg of legs) {
      if (leg.conclusion !== "success") throw new Error(`${leg.name} is ${leg.conclusion}`);
      const log = await gh([
        "api",
        "--allow-escape-sequences",
        `repos/{owner}/{repo}/actions/jobs/${leg.databaseId}/logs`,
      ]);
      for (const raw of log.split("\n")) {
        const match = FILE_LINE.exec(
          raw.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g"), ""),
        );
        if (!match || match[1].startsWith("packages/activerecord-cli/")) continue;
        const ms = match[2] == null ? 0 : Number(match[2]) * (match[3] === "s" ? 1000 : 1);
        table[match[1]] = Math.round(ms);
      }
    }
    tables[adapter] = table;
  }
  return tables;
}

// One line per adapter: the table is data, and a line per file would be
// thousands of diff lines on every refresh.
const body = Object.entries(out)
  .map(([adapter, table]) => `  ${JSON.stringify(adapter)}: ${JSON.stringify(table)}`)
  .join(",\n");
await writeFile(OUT, `{\n${body}\n}\n`);
