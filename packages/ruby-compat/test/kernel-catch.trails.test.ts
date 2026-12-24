import { describe, expect, it } from "vitest";
import { ArgumentError } from "../lib/argument-error.js";
import { excException } from "../lib/exception.js";
import {
  asyncContextAdapterConfig,
  getAsyncContext,
  registerAsyncContextAdapter,
} from "../lib/async-context-adapter.js";
import {
  kernelCatch,
  kernelCatchFrame,
  kernelCatchFramed,
  kernelCatchSync,
  kernelThrow,
  throwDataP,
  UncaughtThrowError,
} from "../lib/kernel-catch.js";

describe("kernelCatch", () => {
  it("raises UncaughtThrowError at the throw site with the inspected tag and value", () => {
    let error: unknown;
    try {
      kernelThrow(":blah", 42);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(UncaughtThrowError);
    expect((error as UncaughtThrowError).name).toBe("UncaughtThrowError");
    expect((error as UncaughtThrowError).message).toBe("uncaught throw :blah");
    expect((error as UncaughtThrowError).tag).toBe(":blah");
    expect((error as UncaughtThrowError).value).toBe(42);
  });

  it("unwinds with a carrier that is not an Error", () => {
    let carrier: unknown;
    const res = kernelCatch(":blah", () => {
      try {
        kernelThrow(":blah", 1);
      } catch (e) {
        carrier = e;
        throw e;
      }
    });
    expect(res).toBe(1);
    expect(carrier).not.toBeInstanceOf(Error);
    expect(throwDataP(carrier)).toBe(true);
    expect(throwDataP(new Error("raised"))).toBe(false);
  });

  it("raises ArgumentError when throw is given no tag", () => {
    const throw0: (...args: unknown[]) => never = kernelThrow;
    expect(() => throw0()).toThrow("wrong number of arguments (given 0, expected 1..2)");
  });

  it("constructs UncaughtThrowError from a tag and value with an optional message", () => {
    const Ctor = UncaughtThrowError as unknown as new (...args: unknown[]) => UncaughtThrowError;
    expect(new Ctor(":a", 1).tag).toBe(":a");
    expect(() => new Ctor(":a", 1).message).toThrow("no implicit conversion of nil into String");
    expect(new Ctor(":a", 1, "uncaught throw %p").message).toBe("uncaught throw :a");
    expect(() => new Ctor(":a")).toThrow(ArgumentError);
    const unformattable = new Ctor(":a", 1, 123);
    expect(() => unformattable.message).toThrow("no implicit conversion of Integer into String");
    expect(() => new Ctor(":a", 1, "m", "n")).toThrow(ArgumentError);
  });

  it("formats the message an UncaughtThrowError is raised again with", () => {
    const Ctor = UncaughtThrowError as unknown as new (...args: unknown[]) => UncaughtThrowError;
    const error = new Ctor(":a", 1, "uncaught throw %p");
    expect(excException(error, "x").message).toBe("x");
    expect(excException(error, "t %p!").toString()).toBe("t :a!");
    expect(error.toString()).toBe("uncaught throw :a");
  });

  it("does not let a child async resource throw to a catch that has settled", async () => {
    let later!: Promise<unknown>;
    await kernelCatch(":blah", () => {
      later = new Promise((resolve) => setTimeout(resolve, 5)).then(() => kernelThrow(":blah"));
      return Promise.resolve();
    });
    await expect(later).rejects.toBeInstanceOf(UncaughtThrowError);
  });

  it("keeps a sync block sync", () => {
    expect(kernelCatch(":blah", () => 1)).toBe(1);
  });

  it("converts a rejected throw from an async block into the thrown value", async () => {
    const res = kernelCatch(":blah", async () => {
      await Promise.resolve();
      kernelThrow(":blah", ":later");
    });
    expect(res).toBeInstanceOf(Promise);
    expect(await res).toBe(":later");
  });

  it("pops the tag once an async block settles", async () => {
    await kernelCatch(":blah", async () => {
      await Promise.resolve();
    });
    expect(() => kernelThrow(":blah")).toThrow(UncaughtThrowError);
  });

  it("does not let a throw in one interleaved catch reach the other", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const results = await Promise.allSettled([
      kernelCatch(":a", async () => {
        await gate;
        return ":a_done";
      }),
      kernelCatch(":b", async () => {
        await Promise.resolve();
        try {
          kernelThrow(":a", ":stolen");
        } finally {
          release();
        }
      }),
    ]);
    expect(results[0]).toEqual({ status: "fulfilled", value: ":a_done" });
    expect(results[1].status).toBe("rejected");
    expect((results[1] as PromiseRejectedResult).reason).toBeInstanceOf(UncaughtThrowError);
  });

  it("catches a throw from an awaited callback", async () => {
    const callback = async () => {
      await Promise.resolve();
      kernelThrow(":abort", ":halted");
    };
    const res = kernelCatch(":abort", () => Promise.resolve(callback()).then(() => ":ran"));
    expect(await res).toBe(":halted");
    expect(() => kernelThrow(":abort")).toThrow(UncaughtThrowError);
  });

  it("unwinds a sync catch to its thrown value and pops its tag", () => {
    expect(kernelCatchSync(":abort", () => kernelThrow(":abort", ":halted"))).toBe(":halted");
    expect(() => kernelThrow(":abort")).toThrow(UncaughtThrowError);
  });

  it("unwinds through a sync catch to an enclosing async catch", async () => {
    const res = kernelCatch(":outer", async () => {
      await Promise.resolve();
      return kernelCatchSync(":inner", () => kernelThrow(":outer", ":unwound"));
    });
    expect(await res).toBe(":unwound");
  });

  it("unwinds from an async catch nested in a sync catch to the sync tag", () => {
    const res = kernelCatchSync(":outer", () => {
      kernelCatch(":inner", () => kernelThrow(":outer", ":unwound"));
      return ":ran";
    });
    expect(res).toBe(":unwound");
  });

  it("pops a sync catch's tag before a thenable its block returns settles", async () => {
    const later = kernelCatchSync(":abort", async () => {
      await Promise.resolve();
      kernelThrow(":abort");
    }) as Promise<unknown>;
    await expect(later).rejects.toBeInstanceOf(UncaughtThrowError);
  });
});

describe("kernelCatchFrame (trails)", () => {
  it("runs sequential framed catches in one async-context frame", () => {
    const base = getAsyncContext();
    let runs = 0;
    registerAsyncContextAdapter("counting", {
      create<T>() {
        const context = base.create<T>();
        return {
          run: <R>(store: T, fn: () => R): R => (runs++, context.run(store, fn)),
          getStore: () => context.getStore(),
        };
      },
    });
    const previous = asyncContextAdapterConfig.adapter;
    asyncContextAdapterConfig.adapter = "counting";
    try {
      const caught = kernelCatchFrame(() =>
        [1, 2, 3].map((i) => kernelCatchFramed("abort", () => kernelThrow("abort", i))),
      );
      expect(caught).toEqual([1, 2, 3]);
      expect(runs).toBe(1);
      const nested = kernelCatchFrame(() =>
        kernelCatchFramed("outer", () => kernelCatchFramed("inner", () => kernelThrow("outer", 2))),
      );
      expect(nested).toBe(2);
      expect(runs).toBe(3);
    } finally {
      asyncContextAdapterConfig.adapter = previous;
    }
  });
});
