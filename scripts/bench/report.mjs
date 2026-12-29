import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { analyzeCpu, serverScore } from "./cpu-profile.mjs";
import { analyzeHeap, heapServerScore } from "./heap-profile.mjs";
import { loadProfile, top } from "./profile-common.mjs";

const [out, rowsArg = "25"] = process.argv.slice(2);
const rows = Number(rowsArg);
const record = JSON.parse(readFileSync(join(out, "record.json"), "utf8"));
const profDir = join(out, "prof");
const has = (ext) => existsSync(profDir) && readdirSync(profDir).some((f) => f.endsWith(ext));
const pct = (x, of) => `${((100 * x) / of).toFixed(2)}%`;
const lines = [];
const table = (head, body) => {
  lines.push(`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`);
  for (const r of body) lines.push(`| ${r.join(" | ")} |`);
  lines.push("");
};
const code = (s) => `\`${s.replaceAll("|", "\\|").replaceAll("`", "'")}\``;

const bench = record.bench ?? "conduit";
const appName =
  bench === "chat" && record.app === "rails" ? record.baseline : (record.app ?? "trails");
lines.push(`# ${bench} bench: ${appName}, ${record.pass ?? "plain"} pass`, "");
if (record.thresholds_ok === false) {
  lines.push(
    `**The measured run crossed the ${bench === "chat" ? "mix's" : "challenge's"} k6 thresholds.**`,
    "",
  );
}
lines.push(
  `trails \`${record.trails_sha?.slice(0, 10)}\`${record.challenge_sha ? `, challenge \`${record.challenge_sha.slice(0, 10)}\`` : ""}, ${record.cpu_model ?? "unknown CPU"}, ${record.date}`,
  "",
);
if (record.cable_backend) {
  lines.push(`Cable: \`${record.cable_backend}\`, cache: \`${record.cache_backend}\`.`, "");
}
table(
  [
    "Users",
    "Requests",
    "req/s",
    "CPU per request",
    "p50",
    "p95",
    "p99",
    "Errors",
    "Peak memory",
    "GC busy",
    ...(bench === "chat"
      ? ["Worker CPU per request", "Redis CPU per request", "Redis peak memory"]
      : []),
  ],
  [
    [
      record.vus,
      record.http_reqs,
      record.req_per_s,
      record.cpu_us_per_req == null ? "n/a" : `${record.cpu_us_per_req} µs`,
      `${record.p50_ms} ms`,
      `${record.p95_ms} ms`,
      `${record.p99_ms} ms`,
      record.error_rate,
      record.peak_rss_bytes == null ? "n/a" : `${Math.round(record.peak_rss_bytes / 1048576)} MB`,
      record.gc_busy_pct == null ? "n/a" : `${record.gc_busy_pct}%`,
      ...(bench === "chat"
        ? [
            record.worker_cpu_us_per_req == null ? "n/a" : `${record.worker_cpu_us_per_req} µs`,
            record.redis_cpu_us_per_req == null ? "n/a" : `${record.redis_cpu_us_per_req} µs`,
            record.redis_peak_memory_bytes == null
              ? "n/a"
              : `${(record.redis_peak_memory_bytes / 1048576).toFixed(1)} MB`,
          ]
        : []),
    ],
  ],
);

if (has(".cpuprofile")) {
  const { profile } = loadProfile(profDir, ".cpuprofile", serverScore);
  const cpu = analyzeCpu(profile);
  lines.push(
    `## CPU by package`,
    "",
    `${(cpu.busy / 1e6).toFixed(1)} s busy of ${(cpu.total / 1e6).toFixed(1)} s sampled.`,
    "",
  );
  table(
    ["Package", "Self time"],
    top(cpu.packages(), rows).map(([k, t]) => [code(k), pct(t, cpu.busy)]),
  );
  lines.push(`## Top self-time functions`, "");
  table(
    ["Function", "Self time"],
    top(cpu.self(), rows).map(([k, t]) => [code(k), pct(t, cpu.busy)]),
  );
}

if (has(".heapprofile") && record.http_reqs > 0) {
  const { profile } = loadProfile(profDir, ".heapprofile", heapServerScore);
  const heap = analyzeHeap(profile);
  const reqs = record.http_reqs;
  const kb = (b) => `${(b / reqs / 1024).toFixed(2)} KB`;
  lines.push(
    `## Bytes per request`,
    "",
    `${(heap.total / reqs / 1024).toFixed(1)} KB allocated per request over the measured run.`,
    "",
  );
  table(
    ["Package", "Per request", "Share"],
    top(heap.packages(), rows).map(([k, b]) => [code(k), kb(b), pct(b, heap.total)]),
  );
  table(
    ["Function", "Per request", "Share"],
    top(heap.self(), rows).map(([k, b]) => [code(k), kb(b), pct(b, heap.total)]),
  );
}

if (has(".heapprofile") && !(record.http_reqs > 0)) {
  lines.push(
    "## Bytes per request",
    "",
    "Not reported: the measured run completed no requests.",
    "",
  );
}

console.log(lines.join("\n"));
