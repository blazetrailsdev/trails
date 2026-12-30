import { readFile, readdir } from "node:fs/promises";

const out = process.argv[2];
const env = (k, d) => (process.env[k] ? Number(process.env[k]) : d);
const chat = process.env.BENCH === "chat";
const gate = process.env.GATE ? process.env.GATE.split(",") : null;
const METRICS = {
  cpu_us_per_req: { fail: env("MAX_CPU_PCT", 1.5) },
  alloc_bytes_per_req: { fail: env("MAX_ALLOC_PCT", chat ? 2 : 3) },
  p95_ms: { warn: env("WARN_P95_PCT", chat ? 5 : 15) },
  p99_ms: chat ? {} : { warn: env("WARN_P99_PCT", 15) },
  peak_rss_bytes: { warn: env("WARN_RSS_PCT", 5) },
  rss_anon_bytes: { warn: env("WARN_RSS_PCT", 5) },
  req_per_s: {},
  worker_cpu_us_per_req: { warn: env("WARN_WORKER_CPU_PCT", 2) },
  cpu_us_per_delivery: { fail: env("MAX_CABLE_CPU_PCT", 6) },
  memory_bytes_per_socket: { warn: env("WARN_SOCKET_MEMORY_PCT", 10) },
  heap_bytes_per_socket: { fail: env("MAX_SOCKET_HEAP_PCT", 3) },
  redis_cpu_us_per_req: {},
  redis_cpu_us_per_delivery: {},
  redis_peak_memory_bytes: {},
  delivery_p50_ms: {},
  publish_p50_ms: {},
  first_delivery_p50_ms: {},
  fan_out_p50_ms: {},
  post_p50_ms: {},
  delivery_p95_ms: { warn: env("WARN_DELIVERY_P95_PCT", 20) },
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
const incomplete = result.rounds.filter((r) => !rounds.get(r).old || !rounds.get(r).new);
if (env("ROUNDS", 0) > result.rounds.length)
  result.failed.push(`${result.rounds.length} of ${env("ROUNDS", 0)} rounds`);
if (incomplete.length > 0) result.failed.push(`incomplete rounds: ${incomplete.join(",")}`);
const crossed = result.rounds.filter((r) =>
  Object.values(rounds.get(r)).some((record) => record.thresholds_ok === false),
);
if (chat && crossed.length > 0) result.failed.push(`k6 thresholds crossed: ${crossed.join(",")}`);
const backends = (record) =>
  record?.cable_backend && record.cache_backend
    ? `${record.cable_backend} and ${record.cache_backend}`
    : null;
const differing = (read) =>
  [...rounds.values()]
    .map((r) => ({ old: read(r.old), new: read(r.new) }))
    .find((b) => b.old !== null && b.new !== null && b.old !== b.new);
const swapped = differing(backends);
const apps = differing((record) => record?.app ?? null);
const sides = apps ?? swapped;
const reportOnly = chat && sides !== undefined;
if (chat && swapped !== undefined) result.backends = swapped;
if (chat && apps !== undefined) result.apps = apps;
for (const [metric, limit] of Object.entries(METRICS)) {
  const diffs = [];
  for (const { old, new: cur } of rounds.values()) {
    if (old?.[metric] == null || cur?.[metric] == null || old[metric] === 0) continue;
    diffs.push(((cur[metric] - old[metric]) / old[metric]) * 100);
  }
  if (diffs.length === 0) {
    if (gate?.includes(metric) && limit.fail !== undefined)
      result.failed.push(`${metric}: not measured`);
    continue;
  }
  const mean = diffs.reduce((s, d) => s + d, 0) / diffs.length;
  const r = (x) => +x.toFixed(2);
  result.metrics[metric] = {
    mean_pct: r(mean),
    min_pct: r(Math.min(...diffs)),
    max_pct: r(Math.max(...diffs)),
    n: diffs.length,
  };
  if (gate && !gate.includes(metric)) continue;
  if (reportOnly) {
    if (mean > (limit.fail ?? limit.warn ?? Infinity))
      result.warned.push(
        `${metric}: +${r(mean)}% is over its +${limit.fail ?? limit.warn}% limit, not gated: old runs ${sides.old}, new runs ${sides.new}`,
      );
    continue;
  }
  if (limit.fail !== undefined && mean > limit.fail) result.failed.push(metric);
  else if (limit.warn !== undefined && mean > limit.warn) result.warned.push(metric);
}
console.log(JSON.stringify(result, null, 2));
if (result.failed.length > 0) process.exitCode = 1;
