/* global WebSocket, fetch, URLSearchParams */
import { connect } from "node:net";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";

const env = process.env;
const BASE_URL = env.BASE_URL ?? "http://127.0.0.1:3000";
const SOCKETS = Number(env.SOCKETS ?? 100);
const MESSAGES = Number(env.MESSAGES ?? 100);
const RATE = Number(env.RATE ?? 5);
const CONFIRM_TIMEOUT_MS = Number(env.CONFIRM_TIMEOUT_MS ?? 60000);
const DELIVERY_TIMEOUT_MS = Number(env.DELIVERY_TIMEOUT_MS ?? 15000);
const POLL_INTERVAL_S = env.POLL_INTERVAL_S ? Number(env.POLL_INTERVAL_S) : null;
const [out, streamsFile, cookiesFile] = process.argv.slice(2);

const streams = JSON.parse(await readFile(streamsFile, "utf8"));
const cookies = (await readFile(cookiesFile, "utf8")).split("\n").filter((l) => l !== "");
if (SOCKETS > cookies.length || SOCKETS > streams.userRooms.length) {
  throw new Error(`SOCKETS=${SOCKETS} exceeds the ${cookies.length} seeded users`);
}

const cgroupRead = async (file, dir = env.CGROUP_DIR) => {
  if (!dir) return null;
  return readFile(`${dir}/${file}`, "utf8").catch(() => null);
};
const memoryBytes = async () => {
  const v = await cgroupRead("memory.current");
  return v === null ? null : Number(v.trim());
};
const liveHeap = async () => {
  const prof = `${out}/prof`;
  const heap = new Map();
  for (const f of await readdir(prof).catch(() => [])) {
    const pid = f.match(/^heap-(\d+)\.ready$/)?.[1];
    if (!pid) continue;
    const file = `${prof}/heap-${pid}.json`;
    await rm(file, { force: true });
    try {
      process.kill(Number(pid), "SIGPWR");
    } catch {
      continue;
    }
    let usage = null;
    for (let i = 0; i < 300 && usage === null; i++) {
      await new Promise((r) => setTimeout(r, 100));
      usage = await readFile(file, "utf8").catch(() => null);
    }
    if (usage === null) throw new Error(`process ${pid} did not report its heap within 30 s`);
    heap.set(pid, JSON.parse(usage).heapUsed);
  }
  return heap;
};
const cpuUsec = async (dir) => {
  const v = await cgroupRead("cpu.stat", dir);
  const m = v?.match(/^usage_usec (\d+)$/m);
  return m ? Number(m[1]) : null;
};

const identifiers = (i) =>
  [
    { channel: "PresenceChannel", room_id: 1 },
    { channel: "UnreadRoomsChannel" },
    { channel: "HeartbeatChannel" },
    { channel: "RoomMessagesChannel", signed_stream_name: streams.roomMessages },
    { channel: "Turbo::StreamsChannel", signed_stream_name: streams.rooms },
    { channel: "Turbo::StreamsChannel", signed_stream_name: streams.userRooms[i] },
  ].map((id) => JSON.stringify(id));

const roomMessages = identifiers(0)[3];
const sentAt = new Map();
const publishedAt = new Map();
const firstAt = new Map();
const lastAt = new Map();
const postTimes = [];
const latencies = [];
let confirmed = 0;
let rejected = 0;
let received = 0;
let socketErrors = 0;
const seen = Array.from({ length: SOCKETS }, () => new Set());

function open(i) {
  const ws = new WebSocket(BASE_URL.replace(/^http/, "ws") + "/cable", {
    protocols: ["actioncable-v1-json", "actioncable-unsupported"],
    headers: { Origin: BASE_URL, Cookie: `session_token=${cookies[i]}` },
  });
  ws.onopen = () => {
    for (const identifier of identifiers(i)) {
      ws.send(JSON.stringify({ command: "subscribe", identifier }));
    }
  };
  ws.onmessage = ({ data }) => {
    const now = performance.now();
    const frame = JSON.parse(data);
    if (frame.type === "confirm_subscription") confirmed++;
    else if (frame.type === "reject_subscription") rejected++;
    else if (frame.identifier === roomMessages && typeof frame.message === "string") {
      if (!frame.message.includes('action="append"')) return;
      const m = frame.message.match(/cable-bench-(\d+)-/);
      if (!m || seen[i].has(m[1])) return;
      seen[i].add(m[1]);
      received++;
      latencies.push(now - sentAt.get(m[1]));
      if (!firstAt.has(m[1])) firstAt.set(m[1], now);
      lastAt.set(m[1], now);
    }
  };
  ws.onerror = () => socketErrors++;
  return ws;
}

async function watchPublishes() {
  if (env.BENCH_CABLE_BACKEND !== "redis" || !env.REDIS_PORT) return null;
  const stream = JSON.parse(Buffer.from(streams.roomMessages.split("--")[0], "base64").toString());
  const channel = [env.CHANNEL_PREFIX, stream].filter(Boolean).join(":");
  const socket = connect(Number(env.REDIS_PORT), "127.0.0.1");
  let tail = "";
  await new Promise((resolve, reject) => {
    socket.once("error", reject);
    socket.on("data", (data) => {
      const now = performance.now();
      resolve();
      const text = tail + data.toString("latin1");
      for (const [, n] of text.matchAll(/cable-bench-(\d+)-/g)) {
        if (!publishedAt.has(n)) publishedAt.set(n, now);
      }
      tail = text.slice(-32);
    });
    socket.write(`*2\r\n$9\r\nSUBSCRIBE\r\n$${Buffer.byteLength(channel)}\r\n${channel}\r\n`);
  });
  return socket;
}

async function until(cond, timeoutMs) {
  const deadline = performance.now() + timeoutMs;
  while (!cond() && performance.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  return cond();
}

const heapBefore = await liveHeap();
const memoryBefore = await memoryBytes();
const sockets = Array.from({ length: SOCKETS }, (_, i) => open(i));
const expectedSubscriptions = SOCKETS * 6;
const allConfirmed = await until(
  () => confirmed === expectedSubscriptions || rejected > 0 || socketErrors > 0,
  CONFIRM_TIMEOUT_MS,
);
const failures = [];
if (rejected > 0) failures.push(`${rejected} subscriptions were rejected`);
if (socketErrors > 0) failures.push(`${socketErrors} sockets errored`);
if (!allConfirmed || confirmed !== expectedSubscriptions) {
  failures.push(`${confirmed} of ${expectedSubscriptions} subscriptions were confirmed`);
}

let memoryAfter = null;
let heapPerSocket = null;
let cpuBefore = null;
let cpuAfter = null;
let redisCpuBefore = null;
let redisCpuAfter = null;
let postFailures = 0;
if (failures.length === 0) {
  await new Promise((r) => setTimeout(r, 2000));
  memoryAfter = await memoryBytes();
  const [server] = [...(await liveHeap())].sort((a, b) => b[1] - a[1]);
  if (server) heapPerSocket = Math.round((server[1] - heapBefore.get(server[0])) / SOCKETS);

  const poster = { Cookie: `session_token=${cookies[0]}` };
  const res = await fetch(`${BASE_URL}/rooms/1`, { headers: poster });
  const page = await res.text();
  for (const c of res.headers.getSetCookie()) poster.Cookie += `; ${c.split(";")[0]}`;
  const token = page.match(/<meta name="csrf-token" content="([^"]*)"/)[1];
  const publishes = await watchPublishes();
  cpuBefore = await cpuUsec();
  redisCpuBefore = await cpuUsec(env.REDIS_CGROUP_DIR ?? "");
  const start = performance.now();
  const posts = [];
  for (let n = 0; n < MESSAGES; n++) {
    const due = start + (n * 1000) / RATE;
    const wait = due - performance.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const id = `cable-bench-${n}-${Math.random().toString(36).slice(2)}`;
    sentAt.set(String(n), performance.now());
    posts.push(
      fetch(`${BASE_URL}/rooms/1/messages`, {
        method: "POST",
        headers: {
          ...poster,
          Accept: "text/vnd.turbo-stream.html, text/html",
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          authenticity_token: token,
          "message[body]": `<div>${id}</div>`,
          "message[client_message_id]": id,
        }),
      }).then(
        (res) =>
          (res.status === 200 && postTimes.push(performance.now() - sentAt.get(String(n)))) ||
          (postFailures++, console.error(`post ${n}: ${res.status}`)),
        () => postFailures++,
      ),
    );
  }
  await Promise.all(posts);
  await until(() => received === MESSAGES * SOCKETS, DELIVERY_TIMEOUT_MS);
  cpuAfter = await cpuUsec();
  redisCpuAfter = await cpuUsec(env.REDIS_CGROUP_DIR ?? "");
  publishes?.destroy();
  if (publishes && publishedAt.size !== MESSAGES) {
    failures.push(`${publishedAt.size} of ${MESSAGES} publishes were seen on Redis`);
  }
}
for (const ws of sockets) ws.close();

const expected = MESSAGES * SOCKETS;
if (postFailures > 0) failures.push(`${postFailures} posts did not answer 200`);
if (failures.length === 0 && received !== expected) {
  failures.push(`${expected - received} of ${expected} deliveries never arrived`);
}

const percentile = (values, p) => {
  if (values.length === 0) return null;
  const sorted = values.toSorted((a, b) => a - b);
  return +sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)].toFixed(2);
};
const pct = (p) => percentile(latencies, p);
const between = (from, to) =>
  [...to].filter(([n]) => from.has(n)).map(([n, at]) => at - from.get(n));
const publishTimes = between(sentAt, publishedAt);
const firstTimes = between(publishedAt, firstAt);
const fanOutTimes = between(firstAt, lastAt);
const pollMs = Number.isFinite(POLL_INTERVAL_S) ? POLL_INTERVAL_S * 1000 : null;
const solidCable = env.BENCH_CABLE_BACKEND === "solid_cable";
const redisPeak = await cgroupRead("memory.peak", env.REDIS_CGROUP_DIR ?? "");
if (solidCable && pollMs === null) failures.push("Solid Cable's polling interval was not found");
const record = {
  date: new Date().toISOString(),
  bench: "chat",
  baseline: env.BENCH_BASELINE || null,
  cable_backend: env.BENCH_CABLE_BACKEND || null,
  cache_backend: env.BENCH_CACHE_BACKEND || null,
  app: env.BENCH_APP ?? "trails",
  pass: "cable",
  trails_sha: env.TRAILS_SHA ?? null,
  release: env.BENCH_RELEASE || null,
  side: env.BENCH_SIDE || null,
  runner: env.RUNNER_NAME ?? null,
  ok: failures.length === 0,
  failures,
  sockets: SOCKETS,
  subscriptions_expected: expectedSubscriptions,
  subscriptions_confirmed: confirmed,
  subscriptions_rejected: rejected,
  messages: MESSAGES,
  post_rate_per_s: RATE,
  deliveries_expected: expected,
  deliveries_received: received,
  delivery_p50_ms: pct(50),
  delivery_p95_ms: pct(95),
  delivery_p99_ms: pct(99),
  publish_p50_ms: percentile(publishTimes, 50),
  publish_p95_ms: percentile(publishTimes, 95),
  first_delivery_p50_ms: percentile(firstTimes, 50),
  first_delivery_p95_ms: percentile(firstTimes, 95),
  fan_out_p50_ms: percentile(fanOutTimes, 50),
  fan_out_p95_ms: percentile(fanOutTimes, 95),
  post_p50_ms: percentile(postTimes, 50),
  post_p95_ms: percentile(postTimes, 95),
  cpu_us_per_delivery:
    cpuBefore !== null && cpuAfter !== null && received > 0
      ? +((cpuAfter - cpuBefore) / received).toFixed(2)
      : null,
  memory_bytes_per_socket:
    memoryBefore !== null && memoryAfter !== null
      ? Math.round((memoryAfter - memoryBefore) / SOCKETS)
      : null,
  heap_bytes_per_socket: heapPerSocket,
  memory_before_bytes: memoryBefore,
  memory_after_bytes: memoryAfter,
  redis_cpu_us_per_delivery:
    redisCpuBefore !== null && redisCpuAfter !== null && received > 0
      ? +((redisCpuAfter - redisCpuBefore) / received).toFixed(2)
      : null,
  redis_peak_memory_bytes: redisPeak === null ? null : Number(redisPeak.trim()),
  cable_polling_interval_ms: pollMs,
};
await writeFile(`${out}/record.json`, `${JSON.stringify(record)}\n`);

const f = (v, unit = "") => (v === null ? "n/a" : `${v}${unit}`);
await writeFile(
  `${out}/report.md`,
  [
    `## chat cable pass: ${record.app}${record.baseline ? ` (${record.baseline})` : ""}`,
    "",
    `${SOCKETS} sockets, ${confirmed}/${expectedSubscriptions} subscriptions confirmed; ` +
      `${MESSAGES} posts to room 1 at ${RATE}/s. ` +
      `Cable: \`${record.cable_backend}\`, cache: \`${record.cache_backend}\`.`,
    "",
    "| metric | value |",
    "| --- | --- |",
    `| deliveries | ${received} / ${expected} |`,
    `| delivery p50 | ${f(record.delivery_p50_ms, " ms")} |`,
    `| delivery p95 | ${f(record.delivery_p95_ms, " ms")} |`,
    `| delivery p99 | ${f(record.delivery_p99_ms, " ms")} |`,
    `| post sent to publish, p50 / p95 | ${f(record.publish_p50_ms)} / ${f(record.publish_p95_ms, " ms")} |`,
    `| publish to first delivery, p50 / p95 | ${f(record.first_delivery_p50_ms)} / ${f(record.first_delivery_p95_ms, " ms")} |`,
    `| first to last delivery, p50 / p95 | ${f(record.fan_out_p50_ms)} / ${f(record.fan_out_p95_ms, " ms")} |`,
    `| post response, p50 / p95 | ${f(record.post_p50_ms)} / ${f(record.post_p95_ms, " ms")} |`,
    `| web CPU per delivery | ${f(record.cpu_us_per_delivery, " µs")} |`,
    `| web memory per open socket | ${f(record.memory_bytes_per_socket, " B")} |`,
    `| web live heap per open socket | ${f(record.heap_bytes_per_socket, " B")} |`,
    `| Redis CPU per delivery | ${f(record.redis_cpu_us_per_delivery, " µs")} |`,
    `| Redis peak memory | ${f(record.redis_peak_memory_bytes, " B")} |`,
    "",
    !solidCable
      ? `\`${record.cable_backend}\` has no polling interval: a broadcast is pushed to the subscribers.`
      : pollMs === null
        ? "Solid Cable's polling interval was not found."
        : `Solid Cable polls every ${pollMs} ms: a broadcast waits 0–${pollMs} ms ` +
          `(${pollMs / 2} ms on average) for the subscribers' next poll, and that wait ` +
          "is inside every latency above.",
    ...(failures.length ? ["", `**FAILED:** ${failures.join("; ")}`] : []),
    "",
  ].join("\n"),
);
console.log(JSON.stringify(record));
process.exit(failures.length === 0 ? 0 : 1);
