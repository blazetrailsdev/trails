import { execFile } from "child_process";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { promisify } from "util";
import { describe, expect, it } from "vitest";
import { countUnknown, lockfileLost, unknownExceedances } from "../lib/unknown-count.js";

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

  it("counts the members of a ported module, not the object", () => {
    const { members, unknown } = countUnknown(`
      export declare const Helpers: {
        a(): unknown;
        b: () => unknown;
        c: unknown;
        d(value: unknown): string;
        get e(): unknown;
        ClassMethods: { f(): Promise<unknown>; };
        /** @returnsUnknown PERMANENT */
        g(): unknown;
      };
      export declare const Mixed: ({ h(): unknown; }) & typeof Helpers;
      export declare class A { static Shared: { i(): unknown; }; }
      export declare const Empty: {};
    `);
    expect([members, unknown]).toEqual([
      10,
      [
        "Helpers.a",
        "Helpers.b",
        "Helpers.c",
        "Helpers.e",
        "Helpers.ClassMethods.f",
        "Mixed.h",
        "A.Shared.i",
      ],
    ]);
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

describe("lockfileLost", () => {
  it("is true for a dependency the branch dropped or bumped, and not for one it added", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "lockfile-lost-"));
    const git = (...args: string[]) =>
      promisify(execFile)("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
        cwd: root,
      });
    const lock = (...lines: string[]) =>
      fs.writeFile(path.join(root, "pnpm-lock.yaml"), lines.map((line) => `${line}\n`).join(""));
    try {
      await git("init", "-q");
      await lock("a@1.0.0", "b@1.0.0");
      await git("add", ".");
      await git("commit", "-q", "--no-gpg-sign", "-m", "base");
      expect(await lockfileLost("HEAD", root)).toBe(false);
      await lock("a@1.0.0", "b@1.0.0", "c@1.0.0");
      expect(await lockfileLost("HEAD", root)).toBe(false);
      await lock("a@1.0.0", "b@1.1.0");
      expect(await lockfileLost("HEAD", root)).toBe(true);
      await lock("a@1.0.0");
      expect(await lockfileLost("HEAD", root)).toBe(true);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
