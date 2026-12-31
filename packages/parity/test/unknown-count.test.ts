import { execFile } from "child_process";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { promisify } from "util";
import { describe, expect, it } from "vitest";
import {
  changedTypes,
  countUnknown,
  lockfileLost,
  neverCallbackExceedances,
  unknownExceedances,
} from "../lib/unknown-count.js";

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

const never = (text: string, files?: Map<string, string>): string[] =>
  countUnknown(text, "dist/index.d.ts", files).neverCallbacks;

describe("countUnknown's never callbacks", () => {
  it("counts a callback written at the parameter, in each kind of member", () => {
    expect(
      never(`
        export declare function a(block: (value: never) => unknown): void;
        export declare function b(...blocks: ((...args: never[]) => unknown)[]): void;
        export declare const c: (block?: ((x: string, y: never) => void) | string | null) => void;
        export declare const Mod: { d(block: (value: never) => unknown): void; };
        export declare class A {
          constructor(block: (value: never) => unknown);
          e(block: { call(value: never): unknown }["call"]): void;
          static f(...args: [name: string, block: (value: never) => unknown]): void;
          set g(block: (value: never) => unknown);
        }
        export interface I { h(block: (value: never) => unknown): void }
      `),
    ).toEqual(["a", "b", "c", "Mod.d", "A.new", "A#e", "A.f", "A#g", "I#h"]);
  });

  it("counts an option of an object parameter, one level down", () => {
    expect(
      never(`
        interface Options { with: (value: never) => unknown }
        export declare function a(options: { with: (value: never) => unknown }): void;
        export declare function b(...args: [...names: string[], options?: Options]): void;
        export declare function c(options: { nested: { with: (value: never) => unknown } }): void;
      `),
    ).toEqual(["a", "b"]);
  });

  it("counts an option written as a method", () => {
    expect(
      never(`
        type CallbackObject = {
          before?(controller: never): unknown;
        };
        export declare function a(options: { with(value: never): unknown }): void;
        export declare function b(constraint: { call(...args: never[]): unknown }): void;
        export declare function beforeAction(...filters: (string | CallbackObject)[]): void;
      `),
    ).toEqual(["a", "b", "beforeAction"]);
  });

  it("gives an alias its type arguments, and its defaults", () => {
    expect(
      never(`
        type H<A extends unknown[]> = (...args: A) => unknown;
        type Callback<A extends unknown[] = unknown[]> = { call(...args: A): unknown }["call"];
        type Value<T = never> = (value: T) => unknown;
        type Nested<A extends unknown[]> = Callback<A> | null;
        interface Options<T> { with: Value<T> }
        export declare function a(block: H<never[]>): void;
        export declare function b(block: Callback<never[]>): void;
        export declare function c(block: Callback<[user: never, id: string]>): void;
        export declare function d(block: Value): void;
        export declare function e(block: Nested<never[]>): void;
        export declare function f(options: Options<never>): void;
        export declare function g(block: H<[user: unknown]>): void;
        export declare function h(block: Callback): void;
        export declare function i(block: Value<string>): void;
        export declare function j(options: Options<string>): void;
      `),
    ).toEqual(["a", "b", "c", "d", "e", "f"]);
  });

  it("follows an alias in the file, and through a relative import", () => {
    const files = new Map([
      ["dist/hooks.d.ts", "export type Hook = (...args: never[]) => unknown;"],
      ["dist/barrel.d.ts", 'export { Hook } from "./hooks.js";'],
    ]);
    expect(
      never(
        `
          import type { Hook as Imported } from "./barrel.js";
          type Callback = (...args: never[]) => unknown;
          type Options = Record<string, unknown>;
          export declare function a(options?: Options | Callback): void;
          export declare function b(block: Imported): void;
        `,
        files,
      ),
    ).toEqual(["a", "b"]);
  });

  it("does not count what an unannotated callback is not given", () => {
    expect(
      never(`
        type Callback = (...args: never[]) => unknown;
        export declare function constraint<F extends (...args: never[]) => unknown>(fn: F): F;
        export declare function shadow<Callback>(fn: Callback): void;
        export declare function construct(klass: abstract new (...args: never) => unknown): void;
        export declare function self(block: (this: never) => unknown): void;
        export declare function conditional<T>(x: T extends (x: never) => void ? T : string): void;
        export declare function typed(block: (value: unknown) => unknown): void;
        export declare function result(): (value: never) => unknown;
        /** @internal */
        export declare function internal(block: Callback): void;
        declare function hidden(block: Callback): void;
        export declare class A {
          private a(block: Callback): void;
          protected b(block: Callback): void;
          /** @internal */
          c(block: Callback): void;
        }
      `),
    ).toEqual([]);
  });
});

describe("neverCallbackExceedances", () => {
  const user = `import { C } from "./c.js"; export declare function a(block: C): void;`;
  const tree = (alias: string): Map<string, string> =>
    new Map([
      ["dist/a.d.ts", user],
      ["dist/c.d.ts", `export type C = ${alias};`],
    ]);

  it("fails a file above its count, where only the alias it imports changed", () => {
    const typed = tree("(value: string) => unknown");
    const planted = tree("(value: never) => unknown");
    expect(neverCallbackExceedances(typed, planted)).toEqual(["  dist/a.d.ts: 0 → 1 (a)"]);
    expect(neverCallbackExceedances(planted, planted)).toEqual([]);
    expect(neverCallbackExceedances(planted, typed)).toEqual([]);
  });

  it("compares a renamed file with the one it came from", () => {
    const planted = tree("(value: never) => unknown");
    const moved = new Map([
      ["dist/b.d.ts", user],
      ["dist/c.d.ts", planted.get("dist/c.d.ts")!],
    ]);
    const renamed = new Map([["dist/b.d.ts", "dist/a.d.ts"]]);
    expect(neverCallbackExceedances(planted, moved, renamed)).toEqual([]);
  });
});

describe("changedTypes", () => {
  const file = "packages/nokogiri/dist/xml/node.d.ts";
  const node = (members: string, before = "") =>
    new Map([[file, `${before}\nexport declare class Node {\n${members}\n}\n`]]);
  const changed = (was: Map<string, string>, now: Map<string, string>) => changedTypes(was, now);

  it("finds a public member whose type changed, as trails#12033's Node#content and #text did", () => {
    const was = node("get content(): string;\ntext(): string;");
    const now = node("get content(): string | null;\ntext(): string | null;");
    expect(changed(was, now)).toEqual([file]);
    expect(changed(was, was)).toEqual([]);
  });

  it("finds a member or a file that was added or removed", () => {
    const [was, now] = [node("text(): string;"), node("text(): string;\nname(): string;")];
    expect(changed(was, now)).toEqual([file]);
    expect(changed(now, was)).toEqual([file]);
    expect(changed(new Map(), now)).toEqual([file]);
    expect(changed(now, new Map())).toEqual([file]);
  });

  it("ignores a comment", () => {
    const was = node("text(): string;");
    const now = node("/** The text. */\ntext(): string;", "/** @internal */");
    now.set(file, `${now.get(file)}//# sourceMappingURL=node.d.ts.map`);
    expect(changed(was, now)).toEqual([]);
  });

  it("finds a change to an @internal member, which an app may call or override", () => {
    const was = node("/** @internal */\nsendFile(path: string): void;");
    const now = node("/** @internal */\nsendFile(root: string, path: string): void;");
    expect(changed(was, now)).toEqual([file]);
  });

  it.each(["private constructor();", "private cache;", "#cache;", "protected read(): string;"])(
    "finds an added `%s`",
    (member) => {
      expect(changed(node("x(): void;"), node(`${member}\nx(): void;`))).toEqual([file]);
    },
  );

  it("finds a removed subpath and a changed .d.mts file", () => {
    const manifest = (exports: object) =>
      new Map([["packages/nokogiri/package.json", JSON.stringify({ exports })]]);
    const [was, now] = [manifest({ ".": "a", "./xml": "b" }), manifest({ ".": "a" })];
    expect(changed(was, now)).toEqual(["packages/nokogiri/package.json"]);
    const mts = (type: string) =>
      new Map([["packages/libxml2-wasm/dist/nodes.d.mts", `export declare const a: ${type};`]]);
    expect(changed(mts("string"), mts("string | null"))).toHaveLength(1);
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
