import { describe, expect, it } from "vitest";
import { ArgumentError } from "../lib/argument-error.js";
import { asyncContextAdapterConfig } from "../lib/async-context-adapter.js";
import { rbFSleep, Thread } from "../lib/thread.js";
import { Timeout } from "../lib/timeout.js";

describe("Thread.handleInterrupt masks (trails)", () => {
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
  const sleep = () => rbFSleep(0.05);
  const checks = () => tick().then(() => Thread.checkInts());
  const raise = (th: Thread) => th.raise("stop");
  const kill = (th: Thread) => th.kill();
  const never = { Exception: "never" };

  async function interrupted(
    mask: Record<string, string>,
    interrupt: (th: Thread) => unknown,
    region: () => unknown,
  ): Promise<string[]> {
    const log: string[] = [];
    const th = new Thread(async () => {
      try {
        await Thread.handleInterrupt(mask, async () => {
          try {
            await region();
            log.push("ran");
          } catch {
            log.push("inside");
          }
        });
      } catch (error) {
        log.push("outside");
        throw error;
      }
    });
    th.reportOnException = false;
    interrupt(th);
    if (!th.toKill) expect(th.isAlive()).toBe(true);
    await Promise.resolve(th.join()).catch((error: Error) => log.push(error.message));
    expect(th.isAlive()).toBe(false);
    return log;
  }

  for (const [timing, blocking, checked] of [
    ["never", false, false],
    ["on_blocking", true, false],
    ["immediate", true, true],
  ] as const) {
    it(`${timing} times Thread#raise in blockingRegion and checkInts`, async () => {
      const expected = (now: boolean) => (now ? ["inside"] : ["ran", "outside", "stop"]);
      const mask = { RuntimeError: timing };
      expect(await interrupted(mask, raise, sleep)).toEqual(expected(blocking));
      expect(await interrupted(mask, raise, checks)).toEqual(expected(checked));
    });

    it(`${timing} times Thread#kill in blockingRegion and checkInts`, async () => {
      const expected = (now: boolean) => (now ? ["inside"] : ["ran", "outside"]);
      const mask = { Object: timing };
      const nested = () => tick().then(() => Thread.handleInterrupt(mask, () => checks()));
      expect(await interrupted(mask, kill, sleep)).toEqual(expected(blocking));
      expect(await interrupted({ Object: "never" }, kill, nested)).toEqual(expected(checked));
    });
  }

  it("an Exception mask does not hold a kill, and the innermost mask decides", async () => {
    expect(await interrupted(never, kill, sleep)).toEqual(["inside"]);
    const inner = () => Thread.handleInterrupt({ StandardError: "immediate" }, sleep);
    expect(await interrupted(never, raise, inner)).toEqual(["inside"]);
  });

  it("a new thread inherits its creator's masks and not a sibling's", async () => {
    const child = Thread.handleInterrupt(never, () => new Thread(sleep));
    child.raise("stop");
    expect(await child.value()).toBe(0);

    const sibling = Thread.handleInterrupt(never, () => tick());
    const other = new Thread(sleep);
    other.reportOnException = false;
    other.raise("stop");
    await expect(other.value()).rejects.toThrow("stop");
    await sibling;
  });

  it("holds Thread#raise on the current thread, but not Thread#kill", async () => {
    const log: string[] = [];
    const raising = () =>
      Thread.handleInterrupt(never, () => {
        Thread.current().raise("stop");
        log.push("ran");
      });
    expect(raising).toThrow("stop");
    expect(log).toEqual(["ran"]);

    const killed = new Thread(() =>
      Thread.handleInterrupt({ Object: "never" }, () => {
        Thread.current().kill();
        log.push("unreached");
      }),
    );
    expect(await killed.value()).toBeNull();
    expect(log).toEqual(["ran"]);
  });

  it("holds a Timeout whether the mask is inside or around it", async () => {
    for (const region of [sleep, () => new Promise((resolve) => setTimeout(resolve, 50))]) {
      const log: string[] = [];
      const run = () => Promise.resolve(region()).then(() => log.push("ran"));
      const timeout = (block: () => unknown) => Timeout.timeout(0.01, null, null, block);
      const inside = timeout(() => Thread.handleInterrupt(never, run));
      await expect(inside).rejects.toThrow("execution expired");
      const around = Thread.handleInterrupt(never, () =>
        timeout(run).then(() => log.push("after")),
      );
      await expect(around).rejects.toThrow("execution expired");
      expect(log).toEqual(["ran", "ran", "after"]);
    }
  });

  it("lasts until a thenable settles", async () => {
    const th = new Thread(() =>
      Thread.handleInterrupt(never, () => ({
        then: (resolve: (value: unknown) => void) => void sleep().then(resolve),
      })),
    );
    th.reportOnException = false;
    th.raise("stop");
    await expect(Promise.resolve(th.value())).rejects.toThrow("stop");
  });

  it("holds an interrupt without AsyncLocalStorage, and lets masks overlap", async () => {
    asyncContextAdapterConfig.adapter = "fallback";
    try {
      const masked = () => Thread.handleInterrupt(never, sleep);
      await Promise.all([Thread.handleInterrupt(never, () => tick()), masked()]);
      const th = new Thread(masked);
      th.reportOnException = false;
      th.raise("stop");
      await expect(th.value()).rejects.toThrow("stop");
    } finally {
      asyncContextAdapterConfig.adapter = null;
    }
  });

  it("raises ArgumentError for an unknown mask", () => {
    expect(() => Thread.handleInterrupt({ RuntimeError: "xyzzy" }, () => {})).toThrow(
      new ArgumentError("unknown mask signature"),
    );
  });
});
