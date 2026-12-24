import { describe, expect, it } from "vitest";
import { ArgumentError } from "../lib/argument-error.js";
import { rbFSleep, Thread } from "../lib/thread.js";
import { Timeout } from "../lib/timeout.js";

describe("Thread.handleInterrupt masks (trails)", () => {
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

  async function interrupted(
    mask: Record<string, string>,
    interrupt: (th: Thread) => unknown,
    region: () => unknown,
  ): Promise<[string[], unknown]> {
    const log: string[] = [];
    const th = new Thread(async () => {
      try {
        await Thread.handleInterrupt(mask, async () => {
          try {
            await region();
            log.push("ran");
          } catch {
            log.push("inside");
          } finally {
            log.push("ensure");
          }
        });
        log.push("after");
      } catch (error) {
        log.push("outside");
        throw error;
      }
    });
    th.reportOnException = false;
    interrupt(th);
    if (!th.toKill) expect(th.isAlive()).toBe(true);
    const raised = await Promise.resolve(th.join()).then(
      () => null,
      (error: Error) => error.message,
    );
    expect(th.isAlive()).toBe(false);
    return [log, raised];
  }

  const checks = async () => {
    await tick();
    await Thread.checkInts();
  };
  const raise = (th: Thread) => th.raise("stop");
  const kill = (th: Thread) => th.kill();

  it("never holds Thread#raise in checkInts and blockingRegion until the mask is popped", async () => {
    const held = [["ran", "ensure", "outside"], "stop"];
    expect(await interrupted({ RuntimeError: "never" }, raise, () => rbFSleep(0.01))).toEqual(held);
    expect(await interrupted({ Exception: "never" }, raise, checks)).toEqual(held);
  });

  it("on_blocking delivers Thread#raise from blockingRegion only", async () => {
    const mask = { RuntimeError: "on_blocking" };
    const delivered = [["inside", "ensure", "after"], null];
    expect(await interrupted(mask, raise, () => rbFSleep(1))).toEqual(delivered);
    expect(await interrupted(mask, raise, checks)).toEqual([["ran", "ensure", "outside"], "stop"]);
  });

  it("immediate delivers Thread#raise in both", async () => {
    const delivered = [["inside", "ensure", "after"], null];
    const mask = { RuntimeError: "immediate" };
    expect(await interrupted(mask, raise, () => rbFSleep(1))).toEqual(delivered);
    expect(await interrupted(mask, raise, checks)).toEqual(delivered);
  });

  it("never holds Thread#kill under Object and not under Exception", async () => {
    const held = [["ran", "ensure", "outside"], null];
    expect(await interrupted({ Object: "never" }, kill, () => rbFSleep(0.01))).toEqual(held);
    expect(await interrupted({ Object: "never" }, kill, checks)).toEqual(held);
    const [log] = await interrupted({ Exception: "never" }, kill, () => rbFSleep(1));
    expect(log).toEqual(["inside", "ensure", "after"]);
  });

  it("on_blocking delivers Thread#kill from blockingRegion only", async () => {
    const mask = { Object: "on_blocking" };
    expect((await interrupted(mask, kill, () => rbFSleep(1)))[0][0]).toBe("inside");
    expect((await interrupted(mask, kill, checks))[0]).toEqual(["ran", "ensure", "outside"]);
  });

  it("immediate delivers Thread#kill in blockingRegion and checkInts", async () => {
    const mask = { Object: "immediate" };
    expect((await interrupted(mask, kill, () => rbFSleep(1)))[0][0]).toBe("inside");
    const th = new Thread(() =>
      Thread.handleInterrupt({ Object: "never" }, async () => {
        await tick();
        await Thread.handleInterrupt(mask, () => Thread.checkInts());
        return "unreached";
      }),
    );
    th.kill();
    expect(await th.value()).toBeNull();
  });

  it("the innermost mask for the class decides, and a new thread inherits the masks", async () => {
    const mask = { Exception: "never" };
    const [log] = await interrupted(mask, raise, () =>
      Thread.handleInterrupt({ StandardError: "immediate" }, () => rbFSleep(1)),
    );
    expect(log).toEqual(["inside", "ensure", "after"]);

    const child = Thread.handleInterrupt(mask, () => new Thread(() => rbFSleep(0.01)));
    child.raise("stop");
    expect(await child.value()).toBe(0);
  });

  it("holds Thread#raise on the current thread until the mask is popped", () => {
    const log: string[] = [];
    expect(() =>
      Thread.handleInterrupt({ RuntimeError: "never" }, () => {
        Thread.current().raise("stop");
        log.push("ran");
      }),
    ).toThrow("stop");
    expect(log).toEqual(["ran"]);
    expect(Thread.checkInts()).not.toBeInstanceOf(Promise);
  });

  it("holds a Timeout raised into the masked block", async () => {
    const log: string[] = [];
    const timed = Timeout.timeout(0.01, null, null, () =>
      Thread.handleInterrupt({ Exception: "never" }, async () => {
        await rbFSleep(0.05);
        log.push("ran");
      }),
    );
    await expect(timed).rejects.toThrow("execution expired");
    expect(log).toEqual(["ran"]);
  });

  it("raises ArgumentError for an unknown mask", () => {
    expect(() => Thread.handleInterrupt({ RuntimeError: "xyzzy" }, () => {})).toThrow(
      new ArgumentError("unknown mask signature"),
    );
  });
});
