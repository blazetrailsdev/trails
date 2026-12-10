#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * The CI plan: which lanes run and with what matrix, keyed by ci.yml job id.
 * Each planned job reads `fromJSON(needs.plan.outputs.lanes)['<job>']` for its
 * `if:` (`.run`) and `strategy.matrix` (`.matrix`), and the `CI` roll-up
 * accepts a planned job's skip exactly when the plan says it does not run.
 *
 * The plan is computed from the `changes` job's gate outputs (which already
 * fold in the force-all triggers, DB_ADAPTER_RE and the dependency-graph
 * scoping of scripts/ci/sql-lanes.mjs) and the triggering event. Lanes not yet
 * listed here keep their hand-written `if:` in ci.yml.
 */

/** The nightly cron; it exists for sqlite-mem-tests alone. */
export const NIGHTLY = "0 7 * * *";

const FULL = [1, 2, 3];

/**
 * Per lane: `gate`, the `changes` output that must be "true" for it to run
 * (read by the suite-coverage guard; bun-tests names `release`, the only
 * changes output that runs it on a PR besides its label), `disabled` for a
 * lane parked off, `run`, and `shards`.
 */
export const LANES = {
  "sqlite-tests": {
    gate: "activerecord_affected",
    run: (c) => !c.docs && c.ar && dbAdaptersOptIn(c),
    shards: (c) => (c.arScope ? [1] : FULL),
  },
  "sqlite-mem-tests": {
    gate: "activerecord_affected",
    run: (c) =>
      c.schedule === NIGHTLY ||
      (!c.docs &&
        c.ar &&
        (c.sweep ||
          c.out.sqlite_mem_affected === "true" ||
          c.label("run-sqlite-mem") ||
          c.release)),
    shards: () => [1, 2],
  },
  "postgres-tests": {
    gate: "activerecord_affected",
    run: (c) => !c.docs && c.ar && c.out.sqlite_only !== "true" && dbAdaptersOptIn(c),
    shards: (c) => (c.arScope ? [1] : FULL),
  },
  "maria-tests": {
    gate: "activerecord_affected",
    run: (c) => !c.docs && c.ar && c.out.sqlite_only !== "true" && dbAdaptersOptIn(c),
    shards: (c) => (c.arScope ? [1] : FULL),
  },
  "maria-prepared-tests": {
    gate: "activerecord_affected",
    run: (c) =>
      !c.docs && c.ar && (c.sweep || (c.pr && (c.label("run-mysql-prepared") || c.release))),
  },
  "mysql-tests": {
    gate: "activerecord_affected",
    disabled: true,
    run: (c) => !c.docs && c.ar,
  },
  "bun-tests": {
    gate: "release",
    run: (c) => c.sweep || c.label("run-bun") || c.release,
    shards: () => FULL,
  },
  "ar-sqlite-coverage": {
    gate: "activerecord_affected",
    disabled: true,
    run: (c) => !c.docs && c.ar,
  },
  "ar-cli-coverage": {
    gate: "activerecord_affected",
    disabled: true,
    run: (c) => !c.docs && c.ar,
  },
};

/** A draft PR defers the SQL lanes unless an adapter path, a label or a release opts it in. */
function dbAdaptersOptIn(c) {
  return (
    !c.pr ||
    c.draft === false ||
    c.out.db_adapter_affected === "true" ||
    c.label("run-db-adapters") ||
    c.label("run-full-ci") ||
    c.release
  );
}

/**
 * @param {object} input
 * @param {Record<string, string>} input.changes the `changes` job's outputs
 * @param {string} input.event github.event_name
 * @param {string} [input.schedule] github.event.schedule
 * @param {boolean | null} [input.draft] github.event.pull_request.draft
 * @param {string[]} [input.labels] the PR's label names
 */
export function plan({ changes, event, schedule = "", draft = null, labels = [] }) {
  const c = {
    out: changes,
    docs: changes.docs_only === "true",
    ar: changes.activerecord_affected === "true",
    release: changes.release === "true",
    arScope: changes.ar_scope ?? "",
    pr: event === "pull_request",
    sweep: event === "schedule" || event === "workflow_dispatch",
    schedule,
    draft,
    label: (name) => labels.includes(name),
  };
  const lanes = {};
  for (const [job, lane] of Object.entries(LANES)) {
    const runs = lane.run(c);
    const entry = { run: !lane.disabled && runs };
    if (lane.shards) entry.matrix = { shard: lane.shards(c) };
    lanes[job] = entry;
  }
  return { lanes, ar_scope: c.arScope };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = process.env;
  const draft = env.PR_DRAFT === "true" ? true : env.PR_DRAFT === "false" ? false : null;
  const labels = JSON.parse(env.PR_LABELS || "null") ?? [];
  const result = plan({
    changes: JSON.parse(env.CHANGES || readFileSync(0, "utf8")),
    event: env.EVENT_NAME ?? "",
    schedule: env.EVENT_SCHEDULE ?? "",
    draft,
    labels: labels.map((l) => (typeof l === "string" ? l : l.name)),
  });
  console.log(`lanes=${JSON.stringify(result.lanes)}`);
  console.log(`ar_scope=${result.ar_scope}`);
}
