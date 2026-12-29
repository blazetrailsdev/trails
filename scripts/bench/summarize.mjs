// Folds one scripts/bench/{conduit,chat}/run.sh pass into a single JSON record, record.json.
import { readFile, readdir } from "node:fs/promises";
import { cpus } from "node:os";
import { analyzeHeap, heapServerScore } from "./heap-profile.mjs";
import { loadProfile } from "./profile-common.mjs";

const [out, before, after, peak, wallMs, vus, trailsSha, challengeSha] = process.argv.slice(2);
const num = (s) => (s === "" || s === undefined ? null : Number(s));
const summary = JSON.parse(await readFile(`${out}/k6-summary.json`, "utf8"));
const m = summary.metrics;
const reqs = m.http_reqs?.count ?? 0;
const dur = m.http_req_duration ?? {};
const usage = num(after) !== null && num(before) !== null ? num(after) - num(before) : null;

const gcFiles = (await readdir(`${out}/prof`)).filter((f) => f.startsWith("gc-"));
const gc = [];
for (const f of gcFiles) gc.push(...JSON.parse(await readFile(`${out}/prof/${f}`, "utf8")));
const major = gc
  .filter(([, , kind]) => kind === 4 || kind === "major")
  .map(([, d]) => d)
  .sort((a, b) => a - b);
const growth = [];
for (const f of (await readdir(`${out}/prof`)).filter((f) => f.startsWith("gcprof-"))) {
  const { statistics } = JSON.parse(await readFile(`${out}/prof/${f}`, "utf8"));
  const old = (g) => g.heapSpaceStatistics.find((x) => x.spaceName === "old_space").spaceUsedSize;
  for (const s of statistics)
    if (s.gcType === "Scavenge") growth.push(old(s.afterGC) - old(s.beforeGC));
}
const promoted = growth.reduce((a, b) => a + b, 0);
const gcMs = gc.reduce((s, [, d]) => s + d, 0);

const rollup = await readFile(`${out}/smaps_rollup`, "utf8").catch(() => "");
const kb = (key) => {
  const v = rollup.match(new RegExp(`^${key}:\\s+(\\d+) kB`, "m"));
  return v ? Number(v[1]) * 1024 : null;
};
const allocBytes = (await readdir(`${out}/prof`)).some((f) => f.endsWith(".heapprofile"))
  ? analyzeHeap(loadProfile(`${out}/prof`, ".heapprofile", heapServerScore).profile).total
  : null;

const bench = process.env.BENCH_NAME ?? "conduit";
const workerUsage =
  num(process.env.BENCH_WORKER_AFTER) !== null && num(process.env.BENCH_WORKER_BEFORE) !== null
    ? num(process.env.BENCH_WORKER_AFTER) - num(process.env.BENCH_WORKER_BEFORE)
    : null;
const redisUsage =
  num(process.env.BENCH_REDIS_AFTER) !== null && num(process.env.BENCH_REDIS_BEFORE) !== null
    ? num(process.env.BENCH_REDIS_AFTER) - num(process.env.BENCH_REDIS_BEFORE)
    : null;
const round = (x, p = 2) => (x === null || x === undefined ? null : +x.toFixed(p));
console.log(
  JSON.stringify({
    date: new Date().toISOString(),
    ...(bench === "conduit"
      ? {}
      : {
          bench,
          baseline: process.env.BENCH_BASELINE || null,
          cable_backend: process.env.BENCH_CABLE_BACKEND || null,
          cache_backend: process.env.BENCH_CACHE_BACKEND || null,
        }),
    app: process.env.BENCH_APP ?? "trails",
    pass: process.env.BENCH_PASS ?? "plain",
    thresholds_ok: process.env.BENCH_THRESHOLDS_OK !== "false",
    trails_sha: trailsSha,
    challenge_sha: challengeSha || null,
    release: process.env.BENCH_RELEASE || null,
    side: process.env.BENCH_SIDE || null,
    runner: process.env.RUNNER_NAME ?? null,
    runner_os: process.env.ImageOS ?? null,
    cpu_model: cpus()[0]?.model ?? null,
    cpu_count: cpus().length,
    vus: Number(vus),
    http_reqs: reqs,
    req_per_s: round(m.http_reqs?.rate),
    cpu_us_per_req: usage !== null && reqs > 0 ? round(usage / reqs) : null,
    ...(bench === "conduit"
      ? {}
      : {
          worker_cpu_us_per_req:
            workerUsage !== null && reqs > 0 ? round(workerUsage / reqs) : null,
          redis_cpu_us_per_req: redisUsage !== null && reqs > 0 ? round(redisUsage / reqs) : null,
          redis_peak_memory_bytes: num(process.env.BENCH_REDIS_PEAK),
        }),
    p50_ms: round(dur.med),
    p95_ms: round(dur["p(95)"]),
    p99_ms: round(dur["p(99)"]),
    error_rate: round(m.http_req_failed?.value ?? m.http_req_failed?.rate, 5),
    peak_rss_bytes: num(peak),
    rss_anon_bytes: kb("Anonymous"),
    rss_file_bytes:
      kb("Rss") !== null && kb("Anonymous") !== null ? kb("Rss") - kb("Anonymous") : null,
    heap_growth_per_scavenge_bytes: growth.length > 0 ? Math.round(promoted / growth.length) : null,
    promoted_bytes_per_req: growth.length > 0 && reqs > 0 ? Math.round(promoted / reqs) : null,
    alloc_bytes_per_req: allocBytes !== null && reqs > 0 ? Math.round(allocBytes / reqs) : null,
    wall_ms: Number(wallMs),
    gc_count: gcFiles.length ? gc.length : null,
    gc_busy_pct: usage && gcFiles.length ? round((gcMs * 1000 * 100) / usage) : null,
    major_gc_max_ms: major.length ? major.at(-1) : null,
    major_gc_p50_ms: major.length ? major[Math.floor(major.length / 2)] : null,
  }),
);
