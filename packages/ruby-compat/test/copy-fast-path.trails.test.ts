import { describe, it, expect } from "vitest";
import { rbObjDup, rbObjClone, rbObjSingletonClass } from "../lib/index.js";

describe("copy protocol fast paths", () => {
  it("dups a plain-data object, unfrozen, through initializeDup", () => {
    const seen: unknown[] = [];
    class Point {
      x = 1;
      y = 2;
      initializeDup(orig: unknown) {
        seen.push(orig);
      }
    }
    const orig = Object.freeze(new Point());
    const dup = rbObjDup(orig);
    expect(dup).not.toBe(orig);
    expect(dup).toBeInstanceOf(Point);
    expect({ x: dup.x, y: dup.y }).toEqual({ x: 1, y: 2 });
    expect(Object.isFrozen(dup)).toBe(false);
    expect(seen).toEqual([orig]);
  });

  it("does not carry a singleton class through dup", () => {
    class Point {
      x = 1;
    }
    const orig = new Point();
    const singleton = rbObjSingletonClass(orig);
    const dup = rbObjDup(orig);
    expect(Object.getPrototypeOf(dup)).toBe(Point.prototype);
    expect(Object.getPrototypeOf(orig)).toBe(singleton.prototype);
  });

  it("falls back to initializeCopy when the hook name is not a function", () => {
    const seen: string[] = [];
    class Point {
      x = 1;
      initializeCopy() {
        seen.push("copy");
      }
    }
    (Point.prototype as unknown as Record<string, unknown>).initializeClone = 1;
    rbObjClone(new Point());
    expect(seen).toEqual(["copy"]);
  });
});
