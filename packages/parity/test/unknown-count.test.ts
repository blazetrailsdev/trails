import { describe, expect, it } from "vitest";
import { countUnknown, unknownExceedances } from "../lib/unknown-count.js";

const unknown = (text: string): string[] => countUnknown(text).unknown;

describe("countUnknown", () => {
  it("counts exported functions and values that are or return unknown", () => {
    expect(
      unknown(`
        export declare function a(): unknown;
        export declare function b(): Promise<unknown>;
        declare function c(): unknown;
        declare function hidden(): unknown;
        export { c as d };
        export declare const e: unknown, f: (x: string) => unknown, g: string;
        export declare namespace N { function h(): unknown; }
      `),
    ).toEqual(["a", "b", "c", "e", "f", "N.h"]);
  });

  it("counts public and protected members, a static one apart from an instance one", () => {
    expect(
      unknown(`
        export declare class A {
          private x;
          private y(): unknown;
          #z: unknown;
          protected p: unknown;
          get g(): unknown;
          set g(value: unknown);
          m(): unknown;
          static m(): Promise<unknown>;
          f: () => unknown;
        }
        export interface I { p: unknown; m(): unknown; block?: () => unknown }
      `),
    ).toEqual(["A#p", "A#g", "A#m", "A.m", "A#f", "I#p", "I#m"]);
  });

  it("does not count parameters, type arguments or a setter", () => {
    expect(
      unknown(`
        export declare function a(value: unknown): Record<string, unknown>;
        export declare function b(): Promise<unknown[]>;
        export declare class C { set only(value: unknown); }
      `),
    ).toEqual([]);
  });

  it("counts the overloads of a name once", () => {
    const { members, unknown } = countUnknown(`
      export declare function a(x: string): string;
      export declare function a(x: number): unknown;
      export declare function a(x: object): unknown;
    `);
    expect([members, unknown]).toEqual([1, ["a"]]);
  });

  it("leaves out a member with a receipt, and faults a receipt that is wrong", () => {
    const { unknown, faults } = countUnknown(`
      export declare class A {
        /** @returnsUnknown PERMANENT */
        a(): unknown;
        /** @returnsUnknown CONVERGEABLE type-the-thing-here */
        b: unknown;
        /** @returnsUnknown because */
        c(): unknown;
        /** @returnsUnknown CONVERGEABLE */
        d(): unknown;
        /** @returnsUnknown PERMANENT */
        e(): string;
      }
    `);
    expect(unknown).toEqual([]);
    expect(faults).toEqual([
      expect.stringContaining("A#c: @returnsUnknown takes PERMANENT"),
      expect.stringContaining("A#d: @returnsUnknown takes PERMANENT"),
      "A#e: @returnsUnknown on a member that is not `unknown`",
    ]);
  });
});

describe("unknownExceedances", () => {
  const one = "export declare function a(): unknown;";
  const two = `${one}\nexport declare function b(): unknown;`;

  it("fails a file above its count, a new one against zero", () => {
    expect(unknownExceedances(new Map([["f", one]]), new Map([["f", two]]))).toEqual([
      "  f: 1 → 2 (b)",
    ]);
    expect(unknownExceedances(new Map(), new Map([["f", one]]))).toEqual(["  f: 0 → 1 (a)"]);
    expect(unknownExceedances(new Map([["f", two]]), new Map([["f", one]]))).toEqual([]);
    const receipted = `/** @returnsUnknown PERMANENT */ ${one}`;
    expect(unknownExceedances(new Map(), new Map([["f", receipted]]))).toEqual([]);
  });

  it("compares a renamed file with the one it came from", () => {
    const renamed = new Map([["new", "old"]]);
    expect(unknownExceedances(new Map([["old", one]]), new Map([["new", one]]), renamed)).toEqual(
      [],
    );
  });
});
