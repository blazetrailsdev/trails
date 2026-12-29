import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { buildViews } from "@blazetrails/trails-tsc";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { init } from "@blazetrails/trails-tsc/ts-plugin";
import ts5 from "typescript-5";
import { typecheck } from "../../lib/tsc-wrapper/cli.js";

const HELPERS = `export const PostsHelper = {
  isEdit(): Promise<boolean> { return Promise.resolve(false); },
  maybe(): Promise<string> | null { return null; },
  derived(): Loading { return new Loading(() => {}); },
  anything(): any { return null; },
  isPlain(): boolean { return true; },
  each(block: () => unknown): string { block(); return ""; },
};
export class Loading extends Promise<void> {}
`;

const CHECKS = ["trails build", "the editor plugin"] as const;

describe.each(CHECKS)("a promise as a condition in a view, in %s", (checker) => {
  let root: string;

  const write = (rel: string, body: string): void => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), body);
  };

  async function check(views: Record<string, string>): Promise<string[]> {
    fs.rmSync(path.join(root, "app/views"), { recursive: true, force: true });
    fs.rmSync(path.join(root, ".trails"), { recursive: true, force: true });
    for (const [name, body] of Object.entries(views)) write(`app/views/posts/${name}`, body);
    await buildViews({ cwd: root, viewsDir: "app/views" });
    if (checker === "the editor plugin") return editorDiagnostics(Object.keys(views));
    const { output } = await typecheck({ configPath: path.join(root, "tsconfig.json") });
    return output.split("\n").filter((line) => / error TS2801/u.test(line));
  }

  function editorDiagnostics(names: readonly string[]): string[] {
    const { options } = ts5.parseJsonConfigFileContent(
      ts5.readConfigFile(path.join(root, "tsconfig.json"), ts5.sys.readFile).config,
      ts5.sys,
      root,
    );
    const files = names.map((name) => path.join(root, "app/views/posts", name));
    const host: ts5.LanguageServiceHost = {
      getScriptFileNames: () => files,
      getScriptVersion: () => "1",
      getScriptSnapshot: (f) =>
        fs.existsSync(f) ? ts5.ScriptSnapshot.fromString(fs.readFileSync(f, "utf8")) : undefined,
      getCurrentDirectory: () => root,
      getCompilationSettings: () => ({ ...options, allowNonTsExtensions: true }),
      getDefaultLibFileName: (o) => ts5.getDefaultLibFilePath(o),
      fileExists: (f) => fs.existsSync(f),
      readFile: (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : undefined),
    };
    const service = init({ typescript: ts5 }).create({
      languageService: ts5.createLanguageService(host),
      languageServiceHost: host,
      project: { getCurrentDirectory: () => root },
      config: {},
    });
    return files.flatMap((file) => {
      const source = ts5.createSourceFile(file, fs.readFileSync(file, "utf8"), 99);
      return service
        .getSemanticDiagnostics(file)
        .filter((d) => d.code === 2801)
        .map((d) => {
          const { line, character } = source.getLineAndCharacterOfPosition(d.start!);
          return `${path.relative(root, file)}(${line + 1},${character + 1}): error TS2801`;
        });
    });
  }

  beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "promise-conditions-"));
    write(
      "stubs/actionview.d.ts",
      "export interface TemplateRegistry {}\nexport interface ViewAssigns {}\nexport type TemplateLocals<T> = T;\nexport declare class Base {}\n",
    );
    write("stubs/actionpack.d.ts", "export declare namespace ActionController { class Base {} }\n");
    write("app/helpers/posts-helper.ts", HELPERS);
    write(
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          strict: true,
          noEmit: true,
          types: [],
          paths: {
            "@blazetrails/actionview": ["./stubs/actionview.d.ts"],
            "@blazetrails/actionpack": ["./stubs/actionpack.d.ts"],
          },
        },
        include: ["app", ".trails/views"],
      }),
    );
  });

  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  it("reports each place a view reads a truth value, at the template's line", async () => {
    const lines = await check({
      "not.html.tse": "<p>\n<% if (!isEdit()) { %>You may not edit this.<% } %>\n</p>\n",
      "if.html.tse": "\n<% if (maybe()) { %>a<% } %>\n",
      "while.html.tse": "\n\n<% while (isEdit()) { %>a<% } %>\n",
      "ternary.html.tse": '<%= maybe() ? "a" : "b" %>\n',
      "and.html.tse": '<%= isEdit() && "a" %>\n',
      "or.html.tse": '<%= isPlain() || maybe() || "a" %>\n',
      "derived.html.tse": "<% if (!derived()) { %>a<% } %>\n",
      "block.html.tse": "<%= each(() => { %>\n<% if (!isEdit()) { %>a<% } %>\n<% }) %>\n",
    });
    const at = Object.fromEntries(
      lines.map((line) => /(\w+)\.html\.tse\((\d+,\d+)\)/u.exec(line)!.slice(1, 3)),
    );
    expect(at).toEqual({
      not: "2,9",
      if: "2,8",
      while: "3,11",
      ternary: "1,5",
      and: "1,5",
      or: "1,18",
      derived: "1,9",
      block: "2,9",
    });
  }, 60_000);

  it("accepts an awaited condition, a plain one and any", async () => {
    expect(
      await check({
        "awaited.html.tse": "<% if (!(await isEdit())) { %>a<% } %>\n",
        "block.html.tse":
          "<%= each(async () => { %>\n<% if (await isEdit()) { %>a<% } %>\n<% }) %>\n",
        "plain.html.tse": '<%= isPlain() && !anything() ? "a" : "b" %>\n',
      }),
    ).toEqual([]);
  }, 60_000);
});
