import { describe, expect, test } from "vitest";
import { posix, win32 } from "node:path";
import { classKey } from "../../lib/type-virtualization/transitive-extends-walker.js";
import { resolveAutoImports } from "../../lib/type-virtualization/auto-import.js";

const SOURCE =
  "export class Post extends Base {\n" +
  "  static {\n" +
  '    this.belongsTo("author");\n' +
  "  }\n" +
  "}\n";

function specifier(fromFile: string, toFile: string): string | undefined {
  const registry = new Map([[classKey(toFile, "Author"), toFile]]);
  const [line] = resolveAutoImports(SOURCE, fromFile, registry, { isModelClass: () => true });
  return /from "(.*)";$/.exec(line ?? "")?.[1];
}

function expected(path: typeof posix, fromFile: string, toFile: string): string {
  let rel = path
    .relative(path.dirname(path.resolve(fromFile)), path.resolve(toFile))
    .replace(/\\/g, "/");
  if (!rel.startsWith(".")) rel = "./" + rel;
  return rel.replace(/\.tsx?$/, ".js");
}

const POSIX: ReadonlyArray<[string, string]> = [
  ["/app/models/post.ts", "/app/models/author.ts"],
  ["/app/models/post.ts", "/app/models/people/author.ts"],
  ["/app/models/blog/post.ts", "/app/models/author.ts"],
  ["/app/models/blog/post.ts", "/app/lib/people/author.tsx"],
  ["/app/models/post.ts", "/author.ts"],
  ["/app/./models//post.ts", "/app/models/./people//author.ts"],
  ["/app/models/../models/blog/post.ts", "/app/models/blog/../author.ts"],
  ["/../../app/models/post.ts", "/app/../../../lib/author.ts"],
  ["/App/Models/post.ts", "/app/models/author.ts"],
  ["app/models/post.ts", "app/models/people/author.ts"],
  ["app/models/post.ts", "/app/models/author.ts"],
  ["./app/../post.ts", "../lib/author.ts"],
];

const WIN32: ReadonlyArray<[string, string]> = [
  ["C:\\app\\models\\post.ts", "C:\\app\\models\\author.ts"],
  ["C:\\app\\models\\blog\\post.ts", "C:\\app\\lib\\author.ts"],
  ["C:\\app\\models\\post.ts", "c:\\APP\\Models\\people\\author.ts"],
  ["c:\\App\\models\\post.ts", "C:\\app\\MODELS\\author.ts"],
  ["C:\\app\\.\\models\\\\post.ts", "C:\\app\\models\\..\\lib\\.\\author.ts"],
  ["C:\\..\\..\\app\\post.ts", "C:\\app\\..\\..\\author.ts"],
  ["C:/app/models/post.ts", "C:\\app\\lib\\author.ts"],
  ["C:\\app\\models\\post.ts", "D:\\app\\models\\author.ts"],
  ["d:\\app\\post.ts", "D:\\app\\author.ts"],
  ["\\\\server\\share\\app\\post.ts", "\\\\server\\share\\lib\\author.ts"],
  ["\\\\Server\\Share\\app\\post.ts", "\\\\server\\share\\app\\author.ts"],
  ["\\\\server\\share\\app\\post.ts", "C:\\app\\author.ts"],
  ["C:\\app\\post.ts", "\\\\server\\share\\author.ts"],
];

describe("resolveAutoImports relative specifier", () => {
  test.each(POSIX)("matches path.posix.relative: %s -> %s", (fromFile, toFile) => {
    expect(specifier(fromFile, toFile)).toBe(expected(posix, fromFile, toFile));
  });

  test.each(WIN32)("matches path.win32.relative: %s -> %s", (fromFile, toFile) => {
    expect(specifier(fromFile, toFile)).toBe(expected(win32, fromFile, toFile));
  });
});

describe("resolveAutoImports — two models of one name", () => {
  test.each([
    ["/app/models/post.ts", "/app/models/author.ts"],
    ["/app/models/shop/admin/post.ts", "/app/models/shop/author.ts"],
    ["/app/models/shop.ts", "/app/models/shop/author.ts"],
  ])("imports the one in the namespace of %s", (fromFile, toFile) => {
    const files = ["/app/models/author.ts", "/app/models/shop/author.ts"];
    const registry = new Map(files.map((file) => [classKey(file, "Author"), file]));
    const [line] = resolveAutoImports(SOURCE, fromFile, registry, { isModelClass: () => true });
    expect(line).toContain(`"${expected(posix, fromFile, toFile)}"`);
  });
});

describe("resolveAutoImports — a polymorphic belongs_to", () => {
  const registry = new Map([["/app/models/admin/base.ts#Base", "/app/models/admin/base.ts"]]);
  const resolve = (body: string): string[] =>
    resolveAutoImports(
      `export class Comment extends ApplicationRecord {\n  static {\n${body}  }\n}\n`,
      "/app/models/comment.ts",
      registry,
      { isModelClass: () => true },
    );

  test("imports nothing for the polymorphic reader", () => {
    expect(resolve('    this.belongsTo("commentable", { polymorphic: true });\n')).toEqual([]);
  });

  test("imports an app model named Base beside a polymorphic reader", () => {
    expect(
      resolve(
        '    this.belongsTo("commentable", { polymorphic: true });\n    this.belongsTo("base");\n',
      ),
    ).toEqual(['import type { Base } from "./admin/base.js";']);
  });
});
