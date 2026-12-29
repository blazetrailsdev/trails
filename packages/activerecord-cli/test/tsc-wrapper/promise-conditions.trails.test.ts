import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { buildViews } from "@blazetrails/trails-tsc";
import { init } from "@blazetrails/trails-tsc/ts-plugin";
import ts from "typescript-5";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

type At = Record<string, string>;

const CASES: [name: string, view: string, at: string | null][] = [
  ["not", "<p>\n<% if (!isEdit()) { %>You may not edit this.<% } %>\n</p>\n", "2,9"],
  ["if", "\n<% if (maybe()) { %>a<% } %>\n", "2,8"],
  ["while", "\n\n<% while (isEdit()) { %>a<% } %>\n", "3,11"],
  ["for", "\n<% for (; isEdit(); ) { %>a<% } %>\n", "2,11"],
  ["do", "<% do { %>a<% } while (isEdit()); %>\n", "1,24"],
  ["ternary", '<%= maybe() ? "a" : "b" %>\n', "1,5"],
  ["and", '<%= isEdit() && "a" %>\n', "1,5"],
  ["or", '<%= isPlain() || maybe() || "a" %>\n', "1,18"],
  ["derived", "<% if (!derived()) { %>a<% } %>\n", "1,9"],
  ["block", "<%= each(() => { %>\n<% if (!isEdit()) { %>a<% } %>\n<% }) %>\n", "2,9"],
  ["awaited", "<% if (!(await isEdit())) { %>a<% } %>\n", null],
  [
    "awaited_block",
    "<%= each(async () => { %>\n<% if (await isEdit()) { %>a<% } %>\n<% }) %>\n",
    null,
  ],
  ["plain", '<%= isPlain() && !anything() ? "a" : "b" %>\n', null],
];

describe("a promise as a condition in a view", () => {
  let root: string;

  const write = (rel: string, body: string): void => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), body);
  };

  async function check(views: Record<string, string>): Promise<{ build: At; editor: At }> {
    fs.rmSync(path.join(root, "app/views"), { recursive: true, force: true });
    fs.rmSync(path.join(root, ".trails"), { recursive: true, force: true });
    for (const [name, body] of Object.entries(views)) {
      write(`app/views/posts/${name}.html.tse`, body);
    }
    await buildViews({ cwd: root, viewsDir: "app/views" });
    const { output } = await typecheck({ configPath: path.join(root, "tsconfig.json") });
    const build = output.split("\n").flatMap((line) => {
      const at = /(\w+)\.html\.tse\((\d+,\d+)\): error TS2801/u.exec(line);
      return at ? [[at[1], at[2]]] : [];
    });
    return { build: Object.fromEntries(build), editor: editor(views) };
  }

  function editor(views: Record<string, string>): At {
    const file = (name: string): string => path.join(root, `app/views/posts/${name}.html.tse`);
    const { config } = ts.readConfigFile(path.join(root, "tsconfig.json"), ts.sys.readFile);
    const { options } = ts.convertCompilerOptionsFromJson(config.compilerOptions, root);
    const host: ts.LanguageServiceHost = {
      getScriptFileNames: () => Object.keys(views).map(file),
      getScriptVersion: () => "1",
      getScriptSnapshot: (f) =>
        fs.existsSync(f) ? ts.ScriptSnapshot.fromString(fs.readFileSync(f, "utf8")) : undefined,
      getCurrentDirectory: () => root,
      getCompilationSettings: () => ({ ...options, allowNonTsExtensions: true }),
      getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
      fileExists: (f) => fs.existsSync(f),
      readFile: (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : undefined),
    };
    const service = init({ typescript: ts }).create({
      languageService: ts.createLanguageService(host),
      languageServiceHost: host,
      project: { getCurrentDirectory: () => root },
      config: {},
    });
    return Object.fromEntries(
      Object.entries(views).flatMap(([name, body]) =>
        service
          .getSemanticDiagnostics(file(name))
          .filter(({ code }) => code === 2801)
          .map(({ start }) => {
            const before = body.slice(0, start).split("\n");
            return [name, `${before.length},${before.at(-1)!.length + 1}`];
          }),
      ),
    );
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

  it("the build and the editor report each at its place in the template", async () => {
    const reported = Object.fromEntries(CASES.map(([name, , at]) => [name, at]));
    const { build, editor } = await check(
      Object.fromEntries(CASES.map(([name, body]) => [name, body])),
    );
    const expected = Object.fromEntries(Object.entries(reported).filter(([, at]) => at !== null));
    expect(build).toEqual(expected);
    expect(editor).toEqual(expected);
  }, 60_000);
});
