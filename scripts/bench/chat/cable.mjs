/* global WebSocket, fetch, URLSearchParams */
// The Action Cable fan-out pass (RFC 0381): SOCKETS sockets each subscribe to the six
// channels Campfire's test/performance/chatter.js subscribes to; once every subscription
// is confirmed, MESSAGES posts go to room 1 at RATE per second, and every socket's
// RoomMessagesChannel append is timed from the moment its post was sent.
import { readFile, writeFile } from "node:fs/promises";

const env = process.env;
const BASE_URL = env.BASE_URL ?? "http://127.0.0.1:3000";
const SOCKETS = Number(env.SOCKETS ?? 100);
const MESSAGES = Number(env.MESSAGES ?? 100);
const RATE = Number(env.RATE ?? 5);
const CONFIRM_TIMEOUT_MS = Number(env.CONFIRM_TIMEOUT_MS ?? 60000);
const DELIVERY_TIMEOUT_MS = Number(env.DELIVERY_TIMEOUT_MS ?? 15000);
const POLL_INTERVAL_S = Number(env.POLL_INTERVAL_S);
const [out, streamsFile, cookiesFile] = process.argv.slice(2);

const streams = JSON.parse(await readFile(streamsFile, "utf8"));
const cookies = (await readFile(cookiesFile, "utf8")).split("\n").filter((l) => l !== "");
if (SOCKETS > cookies.length || SOCKETS > streams.userRooms.length) {
  throw new Error(`SOCKETS=${SOCKETS} exceeds the ${cookies.length} seeded users`);
}

const cgroupRead = async (file) => {
  if (!env.CGROUP_DIR) return null;
  return readFile(`${env.CGROUP_DIR}/${file}`, "utf8").catch(() => null);
};
const memoryBytes = async () => {
  const v = await cgroupRead("memory.current");
  return v === null ? null : Number(v.trim());
};
const cpuUsec = async () => {
  const v = await cgroupRead("cpu.stat");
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
    }
  };
  ws.onerror = () => socketErrors++;
  return ws;
}

async function until(cond, timeoutMs) {
  const deadline = performance.now() + timeoutMs;
  while (!cond() && performance.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  return cond();
}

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
let cpuBefore = null;
let cpuAfter = null;
let postFailures = 0;
if (failures.length === 0) {
  await new Promise((r) => setTimeout(r, 2000));
  memoryAfter = await memoryBytes();

  const poster = { Cookie: `session_token=${cookies[0]}` };
  const res = await fetch(`${BASE_URL}/rooms/1`, { headers: poster });
  const page = await res.text();
  for (const c of res.headers.getSetCookie()) poster.Cookie += `; ${c.split(";")[0]}`;
  const token = page.match(/<meta name="csrf-token" content="([^"]*)"/)[1];
  cpuBefore = await cpuUsec();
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
        (res) => res.status === 200 || (postFailures++, console.error(`post ${n}: ${res.status}`)),
        () => postFailures++,
      ),
    );
  }
  await Promise.all(posts);
  await until(() => received === MESSAGES * SOCKETS, DELIVERY_TIMEOUT_MS);
  cpuAfter = await cpuUsec();
}
for (const ws of sockets) ws.close();

const expected = MESSAGES * SOCKETS;
if (postFailures > 0) failures.push(`${postFailures} posts did not answer 200`);
if (failures.length === 0 && received !== expected) {
  failures.push(`${expected - received} of ${expected} deliveries never arrived`);
}

latencies.sort((a, b) => a - b);
const pct = (p) =>
  latencies.length === 0
    ? null
    : +latencies[
        Math.min(latencies.length - 1, Math.ceil((p / 100) * latencies.length) - 1)
      ].toFixed(2);
const pollMs = Number.isFinite(POLL_INTERVAL_S) ? POLL_INTERVAL_S * 1000 : null;
const record = {
  date: new Date().toISOString(),
  bench: "chat",
  baseline: env.BENCH_BASELINE || null,
  app: env.BENCH_APP ?? "trails",
  pass: "cable",
  trails_sha: env.TRAILS_SHA ?? null,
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
  cpu_us_per_delivery:
    cpuBefore !== null && cpuAfter !== null && received > 0
      ? +((cpuAfter - cpuBefore) / received).toFixed(2)
      : null,
  memory_bytes_per_socket:
    memoryBefore !== null && memoryAfter !== null
      ? Math.round((memoryAfter - memoryBefore) / SOCKETS)
      : null,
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
      `${MESSAGES} posts to room 1 at ${RATE}/s.`,
    "",
    "| metric | value |",
    "| --- | --- |",
    `| deliveries | ${received} / ${expected} |`,
    `| delivery p50 | ${f(record.delivery_p50_ms, " ms")} |`,
    `| delivery p95 | ${f(record.delivery_p95_ms, " ms")} |`,
    `| delivery p99 | ${f(record.delivery_p99_ms, " ms")} |`,
    `| web CPU per delivery | ${f(record.cpu_us_per_delivery, " µs")} |`,
    `| web memory per open socket | ${f(record.memory_bytes_per_socket, " B")} |`,
    "",
    pollMs === null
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
