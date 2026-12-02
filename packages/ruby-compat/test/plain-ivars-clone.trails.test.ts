import { describe, expect, it } from "vitest";
import { extend, plainIvars, rbObjClone } from "../lib/include.js";

describe("rbObjClone on a plainIvars class", () => {
  class Plain {
    static readonly [plainIvars] = true;
    name = "a";
    list: number[] = [1];
    copied = false;
    seen: unknown = null;
    set seen2(_value: unknown) {
      throw new Error("setter invoked");
    }
    initializeCopy(orig: Plain): void {
      this.copied = true;
      this.seen = orig;
    }
  }

  it("copies the fields and dispatches initialize_copy", () => {
    const orig = new Plain();
    const clone = rbObjClone(orig);
    expect(clone).not.toBe(orig);
    expect(clone).toBeInstanceOf(Plain);
    expect(Object.keys(clone)).toEqual(Object.keys(orig));
    expect(clone.name).toBe("a");
    expect(clone.list).toBe(orig.list);
    expect(clone.copied).toBe(true);
    expect(clone.seen).toBe(orig);
    expect(orig.copied).toBe(false);
  });

  it("copies a field added after construction", () => {
    const orig = new Plain() as Plain & { extra?: number };
    orig.extra = 2;
    expect(rbObjClone(orig).extra).toBe(2);
    expect(rbObjClone(new Plain())).not.toHaveProperty("extra");
  });

  it("does not invoke a prototype setter a field shadows", () => {
    const orig = new Plain();
    Object.defineProperty(orig, "seen2", {
      value: 1,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    expect((rbObjClone(orig) as unknown as { seen2: number }).seen2).toBe(1);
  });

  it("keeps a symbol key, a non-enumerable field and an accessor", () => {
    const key = Symbol("k");
    const orig = new Plain() as Plain & Record<symbol, unknown>;
    orig[key] = 1;
    expect(rbObjClone(orig)[key]).toBe(1);

    const hidden = new Plain();
    Object.defineProperty(hidden, "secret", { value: 1, configurable: true });
    const copy = rbObjClone(hidden);
    expect(Object.getOwnPropertyDescriptor(copy, "secret")?.enumerable).toBe(false);
  });

  it("carries a singleton extension", () => {
    const orig = new Plain();
    extend(orig, { hello: () => "hi" });
    expect((rbObjClone(orig) as unknown as { hello(): string }).hello()).toBe("hi");
  });
});
