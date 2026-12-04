// Folds paired.sh's rounds (or alloc-check's single pair) into per-metric paired differences.
// A difference is (new - old) / old per round; the mean across rounds is judged against a threshold.
// Thresholds come from the A/A calibration in README.md ("Paired runs and the release check").
import { readFile, readdir } from "node:fs/promises";

const out = process.argv[2];
const env = (k, d) => (process.env[k] === undefined ? d : Number(process.env[k]));
// A metric over its fail threshold fails the check; one over its warn threshold only warns.
const METRICS = {
  cpu_us_per_req: { fail: env("MAX_CPU_PCT", 4) },
  alloc_bytes_per_req: { fail: env("MAX_ALLOC_PCT", 3) },
  p95_ms: { warn: env("WARN_P95_PCT", 25) },
  p99_ms: { warn: env("WARN_P99_PCT", 25) },
  peak_rss_bytes: { warn: env("WARN_RSS_PCT", 10) },
  rss_anon_bytes: { warn: env("WARN_RSS_PCT", 10) },
  req_per_s: {},
};

const rounds = new Map();
for (const d of await readdir(out, { withFileTypes: true })) {
  const m = d.isDirectory() && d.name.match(/^(.*)-(old|new)$/);
  if (!m) continue;
  const record = await readFile(`${out}/${d.name}/record.json`, "utf8").catch(() => null);
  if (record === null) continue;
  if (!rounds.has(m[1])) rounds.set(m[1], {});
  rounds.get(m[1])[m[2]] = JSON.parse(record);
}

const result = { rounds: [...rounds.keys()].sort(), metrics: {}, failed: [], warned: [] };
for (const [metric, limit] of Object.entries(METRICS)) {
  const diffs = [];
  for (const { old, new: cur } of rounds.values()) {
    if (old?.[metric] == null || cur?.[metric] == null || old[metric] === 0) continue;
    diffs.push(((cur[metric] - old[metric]) / old[metric]) * 100);
  }
  if (diffs.length === 0) continue;
  const mean = diffs.reduce((s, d) => s + d, 0) / diffs.length;
  const r = (x) => +x.toFixed(2);
  result.metrics[metric] = {
    mean_pct: r(mean),
    min_pct: r(Math.min(...diffs)),
    max_pct: r(Math.max(...diffs)),
    n: diffs.length,
  };
  if (limit.fail !== undefined && mean > limit.fail) result.failed.push(metric);
  else if (limit.warn !== undefined && mean > limit.warn) result.warned.push(metric);
}
console.log(JSON.stringify(result, null, 2));
if (result.failed.length > 0) process.exitCode = 1;
