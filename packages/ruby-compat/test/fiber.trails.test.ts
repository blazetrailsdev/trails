import { describe, expect, it } from "vitest";
import { Fiber } from "../lib/fiber.js";
import { FiberError } from "../lib/fiber-error.js";
import { Thread } from "../lib/thread.js";

describe("Fiber", () => {
  it("raises when resuming a terminated fiber", () => {
    const fiber = new Fiber(() => 1);
    expect(fiber.resume()).toBe(1);
    expect(fiber.isAlive()).toBe(false);
    expect(() => fiber.resume()).toThrow(new FiberError("attempt to resume a terminated fiber"));
  });

  it("raises when resuming the current fiber", () => {
    expect(() => Fiber.current().resume()).toThrow("attempt to resume the current fiber");
  });

  it("raises when resumed across threads", async () => {
    const fiber = new Fiber(() => 1);
    await expect(async () => new Thread(() => fiber.resume()).value()).rejects.toThrow(
      "fiber called across threads",
    );
  });

  it("stays alive until an async block settles", async () => {
    let release!: () => void;
    const fiber = new Fiber(() => new Promise<void>((r) => (release = r)));
    const done = fiber.resume();
    expect(fiber.isAlive()).toBe(true);
    release();
    await done;
    expect(fiber.isAlive()).toBe(false);
  });

  it("suspends an async block at Fiber.yield until the next resume", async () => {
    const log: string[] = [];
    const fiber = new Fiber(async () => {
      log.push("a");
      await Fiber.yield();
      log.push("b");
      return "done";
    });
    await fiber.resume();
    expect(log).toEqual(["a"]);
    expect(fiber.isAlive()).toBe(true);
    expect(await fiber.resume()).toBe("done");
    expect(log).toEqual(["a", "b"]);
    expect(fiber.isAlive()).toBe(false);
  });

  it("joins an async segment still in flight instead of resuming it twice", async () => {
    const fiber = new Fiber(async () => {
      await Fiber.yield();
      await Promise.resolve();
      await Fiber.yield();
    });
    await fiber.resume();
    const second = fiber.resume();
    await fiber.resume();
    await second;
    expect(fiber.isAlive()).toBe(true);
    await fiber.resume();
    expect(fiber.isAlive()).toBe(false);
  });

  it("raises when yielding from the root fiber", () => {
    expect(() => Fiber.yield()).toThrow(new FiberError("attempt to yield on a not resumed fiber"));
  });

  it("rejects the resume when the async block raises after a yield", async () => {
    const fiber = new Fiber(async () => {
      await Fiber.yield();
      throw new Error("boom");
    });
    await fiber.resume();
    await expect(fiber.resume()).rejects.toThrow("boom");
    expect(fiber.isAlive()).toBe(false);
  });

  it("raise resumes a suspended fiber with the exception at its yield", async () => {
    const seen: unknown[] = [];
    const fiber = new Fiber(async () => {
      try {
        await Fiber.yield(1);
      } catch (e) {
        seen.push((e as Error).message);
        throw e;
      }
    });
    expect(await fiber.resume()).toBe(1);
    await expect(fiber.raise(new Error("stop"))).rejects.toThrow("stop");
    expect(seen).toEqual(["stop"]);
    expect(fiber.isAlive()).toBe(false);
  });
});

describe("Fiber storage", () => {
  it("hands a new fiber a copy of the storage it was created under", () => {
    new Fiber(() => {
      Fiber.set("shop", 1);
      const child = new Fiber(() => {
        const inherited = Fiber.get("shop");
        Fiber.set("shop", 2);
        return inherited;
      });
      Fiber.set("shop", 3);
      expect(child.resume()).toBe(1);
      expect(Fiber.get("shop")).toBe(3);
    }).resume();
  });

  it("hands a new thread a copy of the storage it was created under", async () => {
    const thread = new Fiber(() => {
      Fiber.set("shop", 1);
      return new Thread(async () => {
        await null;
        return Fiber.get("shop");
      });
    }).resume() as Thread;
    expect(await thread.value()).toBe(1);
  });

  it("keeps one forked key apart from a sibling block and leaves the others shared", () => {
    new Fiber(() => {
      Fiber.set("tags", "outer");
      Fiber.fork("tags", () => {
        Fiber.set("tags", "inner");
        Fiber.set("context", "kept");
        expect(Fiber.get("tags")).toBe("inner");
      });
      expect(Fiber.get("tags")).toBe("outer");
      expect(Fiber.get("context")).toBe("kept");
    }).resume();
  });
});

describe("Thread.forkLocal", () => {
  it("forkLocal gives an async block its own copy of one fiber-local, unseen by a fiber it starts", async () => {
    const thread = Thread.current();
    thread.set("local", "outer");
    const flows = ["a", "b"].map((name) =>
      Thread.forkLocal(":local", async () => {
        expect(thread.get("local")).toBe("outer");
        thread.set("local", name);
        await Promise.resolve();
        expect(thread.keys()).toContain("local");
        expect(await new Thread(() => thread.get("local")).value()).toBe("outer");
        expect(new Fiber(() => thread.get("local")).resume()).toBe("outer");
        const seen = thread.get(":local");
        thread.set("local", null);
        expect(thread.keys()).not.toContain("local");
        return seen;
      }),
    );
    expect(await Promise.all(flows)).toEqual(["a", "b"]);
    expect(thread.get("local")).toBe("outer");
    thread.set("local", null);
  });
});
