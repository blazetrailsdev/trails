import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shardClaims } from "./ar-shard-claims.mts";

const BATCHES = 6;
const QUEUE = "ci-queue/1/maria-tests";
const REFUSED = "Resource not accessible by integration";

function fakeRefsApi(answer = () => undefined, commit = () => 201) {
  const refs = new Set();
  const writes = {};
  const reply = (status, body = {}, headers = {}) =>
    new globalThis.Response(JSON.stringify(body), { status, headers });
  vi.stubGlobal("fetch", async (url, { method, headers, body }) => {
    const leg = Number(headers.authorization.slice("Bearer ".length));
    const path = url.slice("https://git.test/".length);
    await Promise.resolve();
    if (method === "GET") {
      const prefix = `refs/${path.slice("matching-refs/".length).split("?")[0]}`;
      const found = [...refs].filter((ref) => ref.startsWith(prefix));
      return reply(
        200,
        found.map((ref) => ({ ref })),
      );
    }
    if (path === "commits") return reply(commit(), { sha: "c0" });
    const { ref } = JSON.parse(body);
    writes[leg] = (writes[leg] ?? 0) + 1;
    const create = () => (refs.has(ref) ? reply(422) : (refs.add(ref), reply(201)));
    return answer(leg, writes[leg], ref, create, reply) ?? create();
  });
  return { refs, writes };
}

const leg = (index, token = String(index)) =>
  shardClaims({ index, count: 3, queue: QUEUE, api: "https://git.test", token });

async function run(claims, ticks = 1, rerun = null) {
  const ran = [];
  await claims.open();
  for (let i = 0; i < BATCHES; i++) {
    if (!rerun?.has(i) && !(await claims.claim(i))) continue;
    ran.push(i);
    for (let t = 0; t < ticks; t++) await Promise.resolve();
  }
  return ran;
}

const ALL = Array.from({ length: BATCHES }, (_, i) => i);
const covered = (legs) => [...new Set(legs.flat())].sort((a, b) => a - b);
const LIMITS = [
  [
    "the hourly budget",
    (reply) =>
      reply(
        403,
        { message: "API rate limit exceeded" },
        {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 3000),
        },
      ),
  ],
  [
    "a secondary limit",
    (reply) => reply(403, { message: "You have exceeded a secondary rate limit" }),
  ],
  ["a 429", (reply) => reply(429)],
  ["a repeated retry-after: 0", (reply) => reply(429, {}, { "retry-after": "0" })],
];
const refuseFrom = (points) => (index, write, _ref, _create, reply) =>
  write >= points[index - 1] ? reply(403, { message: REFUSED }) : undefined;

beforeEach(() => vi.spyOn(console, "log").mockImplementation(() => {}));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("shardClaims", () => {
  it("runs each batch once when no leg is refused", async () => {
    fakeRefsApi();
    const ran = await Promise.all([run(leg(1), 9), run(leg(2), 30), run(leg(3), 1)]);
    expect(ran.flat().sort()).toEqual(ALL);
  });

  it("splits statically with no token", async () => {
    const ran = await Promise.all([1, 2, 3].map((i) => run(shardClaims({ index: i, count: 3 }))));
    expect(ran).toEqual([
      [0, 3],
      [1, 4],
      [2, 5],
    ]);
  });

  it("takes only its static share of what is left once it is refused, and stops writing", async () => {
    const { writes } = fakeRefsApi(refuseFrom([3]));
    expect(await run(leg(1))).toEqual([0, 3]);
    expect(writes[1]).toBe(3);
  });

  it("runs a batch it claimed whose owner ref is refused", async () => {
    fakeRefsApi(refuseFrom([Infinity, 2]));
    expect(await run(leg(2))).toEqual([0, 1, 4]);
  });

  it("runs every batch wherever one, two or all three legs are refused", async () => {
    const points = [1, 2, 3, 4, 5, 6, 7, 9, Infinity];
    for (const a of points)
      for (const b of points)
        for (const c of points)
          for (const ticks of [
            [1, 1, 1],
            [40, 1, 9],
            [1, 25, 60],
          ]) {
            fakeRefsApi(refuseFrom([a, b, c]));
            const ran = await Promise.all([1, 2, 3].map((i) => run(leg(i), ticks[i - 1])));
            expect(covered(ran), `refused at ${a}, ${b}, ${c}; ticks ${ticks}`).toEqual(ALL);
          }
  });

  it.each([
    ["landed", true],
    ["was lost", false],
  ])("runs a batch whose unanswered claim %s before the refusal", async (_name, landed) => {
    vi.useFakeTimers();
    fakeRefsApi((index, write, _ref, create, reply) => {
      if (index !== 1 || write < 3) return undefined;
      if (write > 3) return reply(403, { message: REFUSED });
      if (landed) create();
      return reply(502);
    });
    const legs = Promise.all([run(leg(1)), run(leg(2), 200), run(leg(3), 200)]);
    await vi.runAllTimersAsync();
    const ran = await legs;
    const unanswered = ran[0][1];
    expect(unanswered % 3).not.toBe(0);
    expect(ran[0].slice(2).every((i) => i % 3 === 0)).toBe(true);
    expect(covered(ran)).toEqual(ALL);
  });

  it.each(LIMITS)("goes static within two minutes of %s running out", async (_name, limit) => {
    vi.useFakeTimers();
    const start = Date.now();
    const { writes } = fakeRefsApi((index, write, _ref, _create, reply) =>
      index === 1 && write >= 3 ? limit(reply) : undefined,
    );
    const legs = Promise.all([run(leg(1)), run(leg(2), 200), run(leg(3), 200)]);
    await vi.runAllTimersAsync();
    const ran = await legs;
    expect(Date.now() - start).toBeLessThanOrEqual(120_000);
    expect(ran[0].slice(1).every((i) => i % 3 === 0)).toBe(true);
    expect(writes[1]).toBeLessThanOrEqual(7);
    expect(covered(ran)).toEqual(ALL);
  });

  it.each(LIMITS)("splits statically when %s refuses every leg's commit", async (_name, limit) => {
    vi.useFakeTimers();
    const reply = (status, body = {}, headers = {}) =>
      new globalThis.Response(JSON.stringify(body), { status, headers });
    vi.stubGlobal("fetch", async () => limit(reply));
    const legs = Promise.all([1, 2, 3].map((i) => run(leg(i))));
    await vi.runAllTimersAsync();
    expect(await legs).toEqual([
      [0, 3],
      [1, 4],
      [2, 5],
    ]);
  });

  it.each(LIMITS)("runs an unanswered claim that %s then refuses", async (_name, limit) => {
    vi.useFakeTimers();
    fakeRefsApi((index, write, _ref, create, reply) => {
      if (index !== 2) return undefined;
      if (write > 1) return limit(reply);
      create();
      return reply(502);
    });
    const ran = run(leg(2));
    await vi.runAllTimersAsync();
    expect(await ran).toEqual([0, 1, 4]);
  });

  it("waits out a limit that resets in time", async () => {
    vi.useFakeTimers();
    fakeRefsApi((_index, write, _ref, _create, reply) =>
      write === 2 ? reply(429, {}, { "retry-after": "90" }) : undefined,
    );
    const ran = run(leg(1));
    await vi.runAllTimersAsync();
    expect(await ran).toEqual(ALL);
  });

  it("reruns the batches it owned and the ones with no owner, refused or not", async () => {
    fakeRefsApi(refuseFrom([Infinity, 4]));
    const [, second] = await Promise.all([run(leg(1), 50), run(leg(2)), run(leg(3), 50)]);
    const again = leg(2);
    const rerun = await again.rerunBatches();
    const ranAgain = await run(again, 1, rerun);
    expect(ranAgain).toEqual(expect.arrayContaining(second));
  });

  it.each([
    ["before", true],
    ["after", false],
  ])("reruns them when the queue commit is refused, listed %s it", async (_name, listFirst) => {
    let status = 201;
    fakeRefsApi(undefined, () => status);
    const [, second] = await Promise.all([run(leg(1), 9), run(leg(2)), run(leg(3), 9)]);
    expect(second.some((i) => i % 3 !== 1)).toBe(true);
    status = 403;
    const again = leg(2);
    if (!listFirst) await again.open();
    const ranAgain = await run(again, 1, await again.rerunBatches());
    expect(ranAgain).toEqual(expect.arrayContaining(second));
  });

  it.each(LIMITS)("fails a rerun that %s keeps from its batches", async (_name, limit) => {
    vi.useFakeTimers();
    const start = Date.now();
    const reply = (status, body = {}, headers = {}) =>
      new globalThis.Response(JSON.stringify(body), { status, headers });
    vi.stubGlobal("fetch", async () => limit(reply));
    const rerun = expect(leg(2).rerunBatches()).rejects.toThrow(/listing .*owner\/ failed with 4/);
    await vi.runAllTimersAsync();
    await rerun;
    expect(Date.now() - start).toBeLessThanOrEqual(120_000);
  });
});
