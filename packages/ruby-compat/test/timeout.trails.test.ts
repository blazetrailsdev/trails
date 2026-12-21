import { describe, expect, it } from "vitest";
import { ArgumentError } from "../lib/argument-error.js";
import { Queue } from "../lib/queue.js";
import { Thread, rbFSleep } from "../lib/thread.js";
import { Timeout } from "../lib/timeout.js";

describe("Timeout.timeout", () => {
  const never = () => new Promise<never>(() => {});

  it("answers the block's value, and yields sec without a timer when it is nil or zero", async () => {
    expect(await Timeout.timeout(5, undefined, undefined, (sec) => sec)).toBe(5);
    expect(await Timeout.timeout(0, undefined, undefined, () => "now")).toBe("now");
    expect(await Timeout.timeout(null, undefined, undefined, (sec) => sec)).toBeNull();
  });

  it("raises Timeout::Error, or the class and message given, once sec has passed", async () => {
    await expect(Timeout.timeout(0.001, undefined, undefined, never)).rejects.toThrow(
      new Timeout.Error("execution expired"),
    );
    await expect(Timeout.timeout(0.001, ArgumentError, "late", never)).rejects.toThrow(
      new ArgumentError("late"),
    );
  });

  it("raises into a block blocked in a region, which unwinds through its finally first", async () => {
    const events: string[] = [];
    await expect(
      Timeout.timeout(0.01, undefined, undefined, async () => {
        try {
          await rbFSleep(1);
        } finally {
          events.push("ensure");
        }
      }),
    ).rejects.toThrow(Timeout.Error);
    expect(events).toEqual(["ensure"]);
  });

  it("leaves a timed-out Queue#pop's wait off the queue", async () => {
    const q = new Queue<number>();
    await expect(Timeout.timeout(0.01, undefined, undefined, () => q.pop())).rejects.toThrow(
      Timeout.Error,
    );
    q.push(1);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(q.length).toBe(1);
  });

  it("lets Thread#kill then join settle a body that rescued the Timeout::Error", async () => {
    const t = new Thread(async () => {
      try {
        await Timeout.timeout(0.01, undefined, undefined, () => rbFSleep(1));
      } catch {
        await never();
      }
    });
    await rbFSleep(0.03);
    t.kill();
    await t.join();
    expect(t.status).toBe("dead");
  });

  it("does not interrupt a concurrent body's region on the same thread", async () => {
    const q = new Queue<string>();
    const other = q.pop();
    await expect(Timeout.timeout(0.01, undefined, undefined, () => rbFSleep(1))).rejects.toThrow(
      Timeout.Error,
    );
    q.push("still waiting");
    expect(await other).toBe("still waiting");
  });
});
