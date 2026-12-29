import { describe, expect, test } from "vitest";
import { posix, win32 } from "node:path";
import { resolveAutoImports } from "../../lib/type-virtualization/auto-import.js";

const SOURCE =
  "export class Post extends Base {\n" +
  "  static {\n" +
  '    this.belongsTo("author");\n' +
  "  }\n" +
  "}\n";

function specifier(fromFile: string, toFile: string): string | undefined {
  const [line] = resolveAutoImports(SOURCE, fromFile, new Set([`${toFile}#Author`]), {
    isModelClass: () => true,
  });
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

describe("resolveAutoImports — same-named models", () => {
  const registry = new Set([
    "/app/models/author.ts#Author",
    "/app/models/admin/author.ts#Author",
    "/app/models/blog/post/author.ts#Author",
  ]);
  const resolve = (fileName: string, defaults?: ReadonlySet<string>): string[] =>
    resolveAutoImports(SOURCE, fileName, registry, { isModelClass: () => true }, defaults);

  test("imports the model in each referrer's own namespace first", () => {
    const sibling = ['import type { Author } from "./author.js";'];
    expect(resolve("/app/models/post.ts")).toEqual(sibling);
    expect(resolve("/app/models/admin/post.ts")).toEqual(sibling);
    expect(resolve("/app/models/blog/post.ts")).toEqual([
      'import type { Author } from "./post/author.js";',
    ]);
    expect(resolve("/app/models/admin/reports/post.ts")).toEqual([
      'import type { Author } from "../author.js";',
    ]);
    expect(resolve("/app/models/news/post.ts")).toEqual([
      'import type { Author } from "../author.js";',
    ]);
    expect(resolve("/lib/post.ts")).toEqual([
      'import type { Author } from "../app/models/author.js";',
    ]);
  });

  test("imports nothing when only sibling namespaces hold the name", () => {
    const siblings = new Set([
      "/app/models/admin/author.ts#Author",
      "/app/models/blog/author.ts#Author",
    ]);
    expect(
      resolveAutoImports(SOURCE, "/app/models/post.ts", siblings, { isModelClass: () => true }),
    ).toEqual([]);
  });

  test("reads the default export of the model it resolved", () => {
    const defaults = new Set(["/app/models/admin/author.ts#Author"]);
    expect(resolve("/app/models/admin/post.ts", defaults)).toEqual([
      'import type Author from "./author.js";',
    ]);
    expect(resolve("/app/models/post.ts", defaults)).toEqual([
      'import type { Author } from "./author.js";',
    ]);
  });
});

describe("resolveAutoImports — a polymorphic belongs_to", () => {
  const registry = new Set(["/app/models/admin/base.ts#Base"]);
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
