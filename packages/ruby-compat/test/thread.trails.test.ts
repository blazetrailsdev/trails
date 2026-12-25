import { describe, expect, it, vi } from "vitest";
import { Monitor, newCond } from "../lib/monitor.js";
import { Queue } from "../lib/queue.js";
import { stderr } from "../lib/process-adapter.js";
import { rbFSleep, sleepHrtime, Thread, vmLeave } from "../lib/thread.js";

function spawn(): Thread {
  return new Thread(() => null);
}

describe("Thread (trails)", () => {
  it("to_s names the line that created the thread, wherever it is read", () => {
    const line = Number(new Error().stack!.split("\n")[1].match(/:(\d+):\d+\)?$/)![1]) + 1;
    const thread = new Thread(() => null);
    const read = (): string => String(thread);
    expect(read()).toContain(`thread.trails.test.ts:${line} `);
  });

  it("to_s names the line that created a subclass thread, not the subclass constructor", () => {
    class Worker extends Thread {
      constructor() {
        super(() => null);
      }
    }
    const line = Number(new Error().stack!.split("\n")[1].match(/:(\d+):\d+\)?$/)![1]) + 1;
    const thread = new Worker();
    expect(String(thread)).toContain(`thread.trails.test.ts:${line} `);
  });

  it("to_s keeps the creation site when the stack limit changes after creation", () => {
    const thread = spawn();
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 0;
    try {
      expect(String(thread)).toMatch(/thread\.trails\.test\.ts:8 dead>$/);
    } finally {
      Error.stackTraceLimit = limit;
    }
  });

  it("formats the creation frame only when to_s reads it", () => {
    const v8 = Error as { prepareStackTrace?: (error: Error, frames: unknown[]) => unknown };
    const prepare = v8.prepareStackTrace;
    let calls = 0;
    v8.prepareStackTrace = (error, frames) => {
      calls++;
      return prepare
        ? prepare(error, frames)
        : `${String(error)}\n${frames.map((f) => `    at ${String(f)}`).join("\n")}`;
    };
    try {
      const thread = spawn();
      expect(calls).toBe(0);
      expect(String(thread)).toMatch(/thread\.trails\.test\.ts:8 dead>$/);
      expect(calls).toBe(1);
    } finally {
      v8.prepareStackTrace = prepare;
    }
  });

  it("reports an exception an async thread dies of on stderr", async () => {
    const write = vi.spyOn(stderr, "write").mockImplementation(() => true);
    try {
      const thread = new Thread(async () => {
        throw new Error("boom");
      });
      await expect(thread.join()).rejects.toThrow("boom");
      expect(String(write.mock.calls[0]?.[0])).toContain(
        "terminated with exception (report_on_exception is true):\nError: boom",
      );
    } finally {
      write.mockRestore();
    }
  });

  it("does not report when report_on_exception is false", async () => {
    const write = vi.spyOn(stderr, "write").mockImplementation(() => true);
    try {
      const thread = new Thread(async () => {
        Thread.current().reportOnException = false;
        throw new Error("quiet");
      });
      await expect(thread.join()).rejects.toThrow("quiet");
      expect(write).not.toHaveBeenCalled();
    } finally {
      write.mockRestore();
    }
  });

  describe("rbFSleep and the process", () => {
    const threadModule = new URL("../lib/thread.ts", import.meta.url).pathname;
    const run = async (body: string) =>
      (await import("node:child_process")).execFileSync(
        process.execPath,
        [
          "--import",
          "tsx",
          "--no-warnings",
          "--input-type=module",
          "-e",
          `import { Thread, rbFSleep } from ${JSON.stringify(threadModule)};\n${body}`,
        ],
        { encoding: "utf8", timeout: 20_000 },
      );

    it("a joined thread's sleep keeps the process alive until it wakes", async () => {
      expect(
        await run(
          `const t = new Thread(async () => { await rbFSleep(0.2); return 1; });\nawait t.join();\nconsole.log("joined");`,
        ),
      ).toBe("joined\n");
    });

    it("a main-thread sleep keeps the process alive until it wakes", async () => {
      expect(await run(`await rbFSleep(0.2);\nconsole.log("woke");`)).toBe("woke\n");
    });

    it("a thread with holdsProcess false does not keep the process alive", async () => {
      const start = Date.now();
      await run(
        `new Thread(async () => { Thread.current().holdsProcess = false; await rbFSleep(60); });\nconsole.log("main done");`,
      );
      expect(Date.now() - start).toBeLessThan(15_000);
    });
  });

  it("reports sleep while blocked and run once woken", async () => {
    const thread = new Thread(() => rbFSleep(0.01));
    expect(thread.status).toBe("sleep");
    await thread.join();
    expect(thread.status).toBe("dead");
  });

  it("join answers a killed thread whose body has already settled", async () => {
    const thread = new Thread(() => rbFSleep());
    thread.kill();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await thread.join()).toBe(thread);
  });

  it("join raises ThreadError when the target is the current thread", async () => {
    const thread: Thread = new Thread(async () => {
      await Promise.resolve();
      return thread.join();
    });
    await expect(thread.join()).rejects.toThrow("Target thread must not be current thread");
  });
});

describe("Thread#kill unwinding (trails)", () => {
  async function unwound(block: () => unknown): Promise<[unknown, string[]]> {
    const log: string[] = [];
    const thread = new Thread(async () => {
      try {
        await block();
        log.push("resumed");
      } finally {
        await new Promise((resolve) => setTimeout(resolve, 5));
        log.push("ensure");
      }
      return "value";
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    thread.kill();
    await thread.join();
    const joined = [...log];
    return [await thread.value(), joined];
  }

  it("runs the ensure of a body in Thread.stop and answers nil for value", async () => {
    expect(await unwound(() => Thread.stop())).toEqual([null, ["ensure"]]);
  });

  it("runs the ensure of a body in Queue#pop and leaves no waiter behind", async () => {
    const queue = new Queue<number>();
    expect(await unwound(() => queue.pop())).toEqual([null, ["ensure"]]);
    queue.push(1);
    expect(await queue.pop()).toBe(1);
  });

  it("runs the ensure of a body in MonitorMixin::ConditionVariable#wait", async () => {
    const monitor = new Monitor();
    const cond = newCond.call(monitor);
    expect(await unwound(() => monitor.synchronize(() => cond.wait()))).toEqual([null, ["ensure"]]);
    expect(await monitor.synchronize(() => "free")).toBe("free");
  });

  it("checkInts passes once a timer has waited out the quantum, and not before", async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(Thread.checkInts()).toBeNull();
    const start = performance.now();
    while (performance.now() - start < 50) {
      await null;
      expect(Thread.checkInts()).toBeNull();
    }
    while (performance.now() - start < 110) await null;
    const ints = Thread.checkInts();
    expect(ints).toBeInstanceOf(Promise);
    await ints;
    expect(Thread.checkInts()).toBeNull();
  });

  it("checkInts never passes while the event loop turns on its own", async () => {
    const start = performance.now();
    while (performance.now() - start < 250) {
      expect(Thread.checkInts()).toBeNull();
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  });

  it("checkInts restarts the quantum after a fake clock discards its timer", async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    vi.useFakeTimers();
    try {
      expect(Thread.checkInts()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(Thread.checkInts()).toBeNull();
  });

  it("checkInts delivers a pending Thread#raise", async () => {
    let started!: () => void;
    const ready = new Promise<void>((resolve) => (started = resolve));
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const th = new Thread(async () => {
      started();
      await gate;
      const ints = Thread.checkInts();
      await ints;
      return "unreached";
    });
    await ready;
    th.raise("interrupted");
    release();
    await expect(th.value()).rejects.toThrow("interrupted");
  });

  it("raise with an exception and a message raises a clone holding the message", async () => {
    const original = new RangeError("original");
    const th = new Thread(() => rbFSleep());
    while (th.status === "run") await Thread.pass();
    th.raise(original, "replaced");
    const error = await th.value().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RangeError);
    expect(error).not.toBe(original);
    expect((error as Error).message).toBe("replaced");
    expect(original.message).toBe("original");
  });

  it("sleepHrtime tells a wakeup from a deadline", async () => {
    expect(await sleepHrtime(0.01)).toBe(false);
    const th = new Thread(() => sleepHrtime(60));
    while (th.status === "run") await Thread.pass();
    await th.run();
    expect(await th.value()).toBe(true);
  });

  it("wakeup ends rbFSleep early", async () => {
    const th = new Thread(() => rbFSleep());
    while (th.status === "run") await Thread.pass();
    th.wakeup();
    expect(await th.value()).toBe(0);
  });

  it("vmLeave raises an interrupt still pending when its block returns, once", async () => {
    const th = new Thread(async () => {
      const raised = await vmLeave(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return "discarded";
      }).catch((e: Error) => e.message);
      return [raised, await vmLeave(() => "next")];
    });
    th.raise("late");
    expect(await th.value()).toEqual(["late", "next"]);
  });

  it("vmLeave raises a pending interrupt over the block's own error", async () => {
    const th = new Thread(async () => {
      const raised = await vmLeave(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        throw new RangeError("own");
      }).catch((e: Error) => e.message);
      return [raised, await vmLeave(() => "next")];
    });
    th.raise("late");
    expect(await th.value()).toEqual(["late", "next"]);
  });

  it("wakeup leaves no timer behind", async () => {
    vi.useFakeTimers();
    try {
      const th = new Thread(() => sleepHrtime(60));
      while (th.status === "run") await Promise.resolve();
      expect(vi.getTimerCount()).toBe(1);
      th.wakeup();
      expect(vi.getTimerCount()).toBe(0);
      expect(await th.value()).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("raise sends the exception its own exception method", async () => {
    class Custom extends Error {
      exception(message: string | null = null) {
        return new RangeError(`via ${message}`);
      }
    }
    for (const message of ["msg", null]) {
      const th = new Thread(() => rbFSleep());
      while (th.status === "run") await Thread.pass();
      th.raise(new Custom(), message);
      await expect(th.value()).rejects.toThrow(`via ${message}`);
    }
  });

  it("raise with a message works when thread.ts is the only module loaded", async () => {
    vi.resetModules();
    const alone = await import("../lib/thread.js");
    const th = new alone.Thread(() => alone.rbFSleep());
    while (th.status === "run") await alone.Thread.pass();
    th.raise(new RangeError("original"), "replaced");
    await expect(th.value()).rejects.toThrow("replaced");
  });

  it("a region whose exec throws is released", async () => {
    const th = new Thread(async () => {
      await Thread.blockingRegion(() => JSON.parse("{")).catch(() => null);
      await new Promise((resolve) => setTimeout(resolve, 20));
      await rbFSleep(1);
    });
    setTimeout(() => th.raise("stop"), 5);
    await expect(th.value()).rejects.toThrow("stop");
  });

  it("forkVariable gives an async block its own copy of one thread variable", async () => {
    const thread = Thread.current();
    thread.threadVariableSet("forked", "outer");
    thread.threadVariableSet("shared", "outer");
    const seen = await Promise.all(
      ["a", "b"].map((value) =>
        Thread.forkVariable("forked", async () => {
          const before = Thread.current().threadVariableGet("forked");
          Thread.current().threadVariableSet("forked", value);
          Thread.current().threadVariableSet("shared", value);
          await Promise.resolve();
          const other = await new Thread(() =>
            Thread.current().threadVariableGet("forked"),
          ).value();
          return [before, Thread.current().threadVariableGet("forked"), other];
        }),
      ),
    );
    expect(seen).toEqual([
      ["outer", "a", null],
      ["outer", "b", null],
    ]);
    expect(thread.threadVariableGet("forked")).toBe("outer");
    expect(thread.threadVariableGet("shared")).toBe("b");
  });
});
