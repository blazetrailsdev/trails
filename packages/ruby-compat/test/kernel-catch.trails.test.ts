import { describe, expect, it } from "vitest";
import { ArgumentError } from "../lib/argument-error.js";
import {
  kernelCatch,
  kernelCatchSettling,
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
    expect(() => Reflect.apply(kernelThrow, undefined, [])).toThrow(
      "wrong number of arguments (given 0, expected 1..2)",
    );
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

describe("kernelCatchSettling", () => {
  it("answers a synchronous block's value and a synchronous throw's value", () => {
    expect(kernelCatchSettling(":abort", () => 1)).toBe(1);
    expect(kernelCatchSettling(":abort", () => kernelThrow(":abort", 2))).toBe(2);
  });

  it("pops its tag when a synchronous block returns", () => {
    kernelCatchSettling(":abort", () => 1);
    expect(() => kernelThrow(":abort")).toThrow(UncaughtThrowError);
  });

  it("resolves to the value thrown after an await", async () => {
    const caught = kernelCatchSettling(":abort", async () => {
      await Promise.resolve();
      kernelThrow(":abort", 3);
    });
    await expect(caught).resolves.toBe(3);
    expect(() => kernelThrow(":abort")).toThrow(UncaughtThrowError);
  });

  it("gives each of two pending blocks its own thrown value", async () => {
    const block = (value: number, turns: number) => async () => {
      for (let i = 0; i < turns; i++) await Promise.resolve();
      kernelThrow(":abort", value);
    };
    const [a, b] = await Promise.all([
      kernelCatchSettling(":abort", block(1, 3)),
      kernelCatchSettling(":abort", block(2, 1)),
    ]);
    expect([a, b]).toEqual([1, 2]);
  });

  it("lets a throw for an outer kernelCatch pass through", () => {
    const outer = kernelCatch(":outer", () =>
      kernelCatchSettling(":abort", () => kernelThrow(":outer", 4)),
    );
    expect(outer).toBe(4);
  });

  it("re-raises an error that is not its throw", async () => {
    const boom = new ArgumentError("boom");
    expect(() =>
      kernelCatchSettling(":abort", () => {
        throw boom;
      }),
    ).toThrow(boom);
    await expect(kernelCatchSettling(":abort", () => Promise.reject(boom))).rejects.toBe(boom);
  });

  it("raises UncaughtThrowError for a throw from an unrelated flow while a block is pending", async () => {
    let release!: () => void;
    const pending = kernelCatchSettling(":abort", () => new Promise<void>((r) => (release = r)));
    const stray = (async () => {
      await Promise.resolve();
      kernelThrow(":abort", 5);
    })();
    await expect(stray).rejects.toBeInstanceOf(UncaughtThrowError);
    release();
    await expect(pending).resolves.toBeUndefined();
  });
});
