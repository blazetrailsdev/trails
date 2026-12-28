import { afterAll, beforeAll, describe, expect, it } from "vitest";
import ts from "typescript-5";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Template } from "@blazetrails/actionview";
import { decodeLineMappings } from "@blazetrails/tse-compiler";
import { pathToFileURL } from "node:url";
import { buildViews } from "../lib/build-views.js";

function write(root: string, rel: string, body: string): void {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body);
}

function scratch(): string {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "trails-tsc-jbuilder-"));
  write(
    cwd,
    "node_modules/@blazetrails/ruby-compat/package.json",
    JSON.stringify({
      name: "@blazetrails/ruby-compat",
      exports: { ".": { types: "./index.d.ts" }, "./object": { types: "./object.d.ts" } },
    }),
  );
  write(
    cwd,
    "node_modules/@blazetrails/ruby-compat/index.d.ts",
    "export declare function hashAref(hash: object, key: unknown): unknown;\nexport declare function keys(hash: object): string[];",
  );
  write(
    cwd,
    "node_modules/@blazetrails/ruby-compat/object.d.ts",
    "export interface TopLevelConstants {}\nexport declare const TopLevel: TopLevelConstants;",
  );
  write(
    cwd,
    "node_modules/@blazetrails/actionview/package.json",
    '{ "name": "@blazetrails/actionview", "types": "index.d.ts" }',
  );
  write(
    cwd,
    "node_modules/@blazetrails/actionview/index.d.ts",
    [
      'export { TopLevel } from "@blazetrails/ruby-compat/object";',
      "export declare class Base { render(...args: unknown[]): string; }",
      "export declare class OutputBuffer {}",
      "export interface ConstantTable {}",
      "export interface ViewAssigns {}",
      "export type ControllerDelegate = never;",
    ].join("\n"),
  );
  write(
    cwd,
    "node_modules/@blazetrails/jbuilder/package.json",
    JSON.stringify({
      name: "@blazetrails/jbuilder",
      exports: { ".": { types: "./jbuilder.d.ts" }, "./*": { types: "./*.d.ts" } },
    }),
  );
  write(
    cwd,
    "node_modules/@blazetrails/jbuilder/jbuilder.d.ts",
    "export declare class Jbuilder {}",
  );
  write(
    cwd,
    "node_modules/@blazetrails/jbuilder/jbuilder-template.d.ts",
    [
      'import { Jbuilder } from "./jbuilder.js";',
      "export declare class JbuilderTemplate extends Jbuilder {",
      "  static new(context: unknown): Promise<JbuilderTemplate>;",
      "  set(key: string, value: unknown): void;",
      "  targetBang(): string | null;",
      "}",
      'declare module "@blazetrails/ruby-compat/object" {',
      "  interface TopLevelConstants { JbuilderTemplate: typeof JbuilderTemplate }",
      "}",
    ].join("\n"),
  );
  write(cwd, "app/controllers/posts-controller.ts", "export class PostsController {}");
  write(cwd, "app/models/post.ts", "export class Post { title: string | null = null; }");
  return cwd;
}

function shimDiagnostics(cwd: string): ts.Diagnostic[] {
  const dir = path.join(cwd, ".trails/views");
  const roots = fs
    .readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".jbuilder.ts"))
    .map((f) => path.join(dir, f));
  const program = ts.createProgram(roots, {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ESNext,
  });
  return ts.getPreEmitDiagnostics(program).filter((d) => d.file?.fileName.startsWith(dir));
}

describe("buildViews jbuilder", () => {
  beforeAll(async () => {
    const jbuilder = path.resolve(import.meta.dirname, "../../jbuilder/lib/jbuilder-template.ts");
    const { JbuilderHandler } = (await import(pathToFileURL(jbuilder).href)) as {
      JbuilderHandler: object;
    };
    Template.registerTemplateHandler("jbuilder", JbuilderHandler as never);
  });
  afterAll(() => Template.unregisterTemplateHandler("jbuilder"));

  it("types json as JbuilderTemplate and binds locals in a virtualized template", async () => {
    const cwd = scratch();
    try {
      write(
        cwd,
        "app/views/posts/show.json.jbuilder",
        'json.set("title", title);\njson.set("id", this.render);',
      );
      await buildViews({ cwd });
      const shim = fs.readFileSync(
        path.join(cwd, ".trails/views/posts/show.json.jbuilder.ts"),
        "utf8",
      );
      expect(shim).toContain('import type {} from "@blazetrails/jbuilder/jbuilder-template";');
      expect(shim).toContain('let title = __lookup("title", true) as Scope<"title">;');
      expect(
        shimDiagnostics(cwd).map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")),
      ).toEqual([]);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("reports a type error in a jbuilder template at the template's line", async () => {
    const cwd = scratch();
    try {
      write(cwd, "app/views/posts/index.json.jbuilder", 'json.set("a", 1);\njson.missing(2);\n');
      await buildViews({ cwd });
      const [diagnostic, ...rest] = shimDiagnostics(cwd);
      expect(rest).toEqual([]);
      expect(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")).toBe(
        "Property 'missing' does not exist on type 'JbuilderTemplate'.",
      );
      const genLine = diagnostic.file!.getLineAndCharacterOfPosition(diagnostic.start!).line;
      const base = path.join(cwd, ".trails/views/posts/index.json.jbuilder");
      const map = JSON.parse(fs.readFileSync(base + ".ts.map", "utf8"));
      const mapping = decodeLineMappings(map.mappings).find((m) => m.genLine === genLine);
      expect(mapping?.srcLine).toBe(1);
      expect(path.resolve(path.dirname(base), map.sources[0])).toBe(
        path.join(cwd, "app/views/posts/index.json.jbuilder"),
      );
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("binds a partial's object local to its model class as a .tse partial does", async () => {
    const cwd = scratch();
    try {
      write(cwd, "app/views/posts/_post.json.jbuilder", 'json.set("title", post.titel);\n');
      await buildViews({ cwd });
      expect(
        shimDiagnostics(cwd).map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")),
      ).toEqual(["Property 'titel' does not exist on type 'Post'. Did you mean 'title'?"]);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("maps an error on a jbuilder template's first line to its column there", async () => {
    const cwd = scratch();
    try {
      write(cwd, "app/views/posts/index.json.jbuilder", "json.missing(2)");
      await buildViews({ cwd });
      const [diagnostic] = shimDiagnostics(cwd);
      const at = diagnostic.file!.getLineAndCharacterOfPosition(diagnostic.start!);
      const base = path.join(cwd, ".trails/views/posts/index.json.jbuilder");
      const map = JSON.parse(fs.readFileSync(base + ".ts.map", "utf8"));
      const mapping = decodeLineMappings(map.mappings)
        .filter((m) => m.genLine === at.line && (m.genCol ?? 0) <= at.character)
        .at(-1)!;
      expect(mapping.srcLine).toBe(0);
      expect((mapping.srcCol ?? 0) + at.character - (mapping.genCol ?? 0)).toBe(5);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("binds an html render site's locals into the .tse twin and not the .json.jbuilder partial", async () => {
    const cwd = scratch();
    try {
      write(cwd, "app/views/posts/index.html.tse", '<%= render("posts/item", { count: 1 }) %>');
      write(cwd, "app/views/posts/_item.html.tse", "<%= count.nope %>");
      write(cwd, "app/views/posts/_item.json.jbuilder", 'json.set("n", count.nope);\n');
      await buildViews({ cwd });
      const tse = fs.readFileSync(path.join(cwd, ".trails/views/posts/_item.html.tse.ts"), "utf8");
      const jbuilder = fs.readFileSync(
        path.join(cwd, ".trails/views/posts/_item.json.jbuilder.ts"),
        "utf8",
      );
      expect(tse).toMatch(/type ObjectLocals = \{ count: number \};/u);
      expect(jbuilder).toContain("type ObjectLocals = {};");
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("binds a variant render site's locals into the html partial and a formatless partial", async () => {
    const cwd = scratch();
    try {
      write(
        cwd,
        "app/views/posts/index.html+phone.tse",
        '<%= render("posts/item", { count: 1 }) %><%= render("posts/note", { size: 2 }) %>',
      );
      write(cwd, "app/views/posts/_item.html.tse", "<%= count %>");
      write(cwd, "app/views/posts/_note.tse", "<%= size %>");
      await buildViews({ cwd });
      const shim = (rel: string) =>
        fs.readFileSync(path.join(cwd, ".trails/views/posts", `${rel}.ts`), "utf8");
      expect(shim("_item.html.tse")).toMatch(/type ObjectLocals = \{ count: number \};/u);
      expect(shim("_note.tse")).toMatch(/type ObjectLocals = \{ size: number \};/u);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("binds a controller render site's locals into every format twin", async () => {
    const cwd = scratch();
    try {
      write(
        cwd,
        "app/controllers/posts-controller.ts",
        [
          "export class PostsController {",
          "  declare render: (options: object) => void;",
          '  index(): void { this.render({ partial: "posts/item", locals: { count: 1 } }); }',
          "}",
        ].join("\n"),
      );
      write(cwd, "app/views/posts/_item.html.tse", "<%= count %>");
      write(cwd, "app/views/posts/_item.json.jbuilder", 'json.set("n", count);\n');
      await buildViews({ cwd });
      const shim = (rel: string) =>
        fs.readFileSync(path.join(cwd, ".trails/views/posts", `${rel}.ts`), "utf8");
      expect(shim("_item.html.tse")).toMatch(/type ObjectLocals = \{ count: number \};/u);
      expect(shim("_item.json.jbuilder")).toMatch(/type ObjectLocals = \{ count: number \};/u);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("binds a turbo_stream render site's locals into an html partial", async () => {
    const cwd = scratch();
    try {
      write(
        cwd,
        "app/views/posts/create.turbo_stream.tse",
        '<%= render({ partial: "posts/item", locals: { count: 1 } }) %>',
      );
      write(cwd, "app/views/posts/_item.html.tse", "<%= count %>");
      await buildViews({ cwd });
      const shim = fs.readFileSync(path.join(cwd, ".trails/views/posts/_item.html.tse.ts"), "utf8");
      expect(shim).toMatch(/type ObjectLocals = \{ count: number \};/u);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });
  it("binds a partialBang site's locals into the .json.jbuilder partial", async () => {
    const cwd = scratch();
    try {
      write(
        cwd,
        "app/views/posts/show.json.jbuilder",
        'await json.partialBang("posts/item", { count: 1 });\nawait json.partialBang({ partial: "posts/note", locals: { size: 2 } });\n',
      );
      write(cwd, "app/views/posts/_item.json.jbuilder", 'json.set("n", count);\n');
      write(cwd, "app/views/posts/_note.json.jbuilder", 'json.set("n", size);\n');
      await buildViews({ cwd });
      const shim = (rel: string) =>
        fs.readFileSync(path.join(cwd, ".trails/views/posts", `${rel}.ts`), "utf8");
      expect(shim("_item.json.jbuilder")).toMatch(/type ObjectLocals = \{ count: number \};/u);
      expect(shim("_note.json.jbuilder")).toMatch(/type ObjectLocals = \{ size: number \};/u);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("binds an arrayBang site's collection element into the .json.jbuilder partial", async () => {
    const cwd = scratch();
    try {
      write(
        cwd,
        "app/views/posts/index.json.jbuilder",
        'await json.arrayBang([1, 2], { partial: "posts/item", as: "item" });\n',
      );
      write(cwd, "app/views/posts/_item.json.jbuilder", 'json.set("n", item);\n');
      await buildViews({ cwd });
      const shim = fs.readFileSync(
        path.join(cwd, ".trails/views/posts/_item.json.jbuilder.ts"),
        "utf8",
      );
      expect(shim).toMatch(/type ObjectLocals = \{[^}]*item: number;/u);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });
  it("binds a partialBang site's extra option keys as the partial's locals", async () => {
    const cwd = scratch();
    try {
      write(
        cwd,
        "app/views/posts/show.json.jbuilder",
        [
          'await json.partialBang({ partial: "posts/item", count: 1 });',
          'await json.arrayBang([1], { partial: "posts/note", as: "note", size: 2 });',
          'await json.partialBang({ partial: "posts/post", collection: ["a"] });',
          "const extra = { depth: 3 };",
          'await json.partialBang("posts/deep", extra);',
          'await json.partialBang("posts/bare");',
        ].join("\n"),
      );
      write(cwd, "app/views/posts/_item.json.jbuilder", 'json.set("n", count);\n');
      write(cwd, "app/views/posts/_note.json.jbuilder", 'json.set("n", size + note);\n');
      write(cwd, "app/views/posts/_post.json.jbuilder", 'json.set("n", post);\n');
      write(cwd, "app/views/posts/_deep.json.jbuilder", 'json.set("n", depth);\n');
      write(cwd, "app/views/posts/_bare.json.jbuilder", 'json.set("n", 1);\n');
      await buildViews({ cwd });
      const shim = (rel: string) =>
        fs.readFileSync(path.join(cwd, ".trails/views/posts", `${rel}.ts`), "utf8");
      expect(shim("_item.json.jbuilder")).toMatch(/type ObjectLocals = \{ count: number \};/u);
      expect(shim("_note.json.jbuilder")).toMatch(/type ObjectLocals = \{[^}]*note: number;/u);
      expect(shim("_note.json.jbuilder")).toMatch(/type ObjectLocals = \{[^}]*size: number/u);
      expect(shim("_deep.json.jbuilder")).toMatch(/type ObjectLocals = \{ depth: number \};/u);
      expect(shim("_post.json.jbuilder")).toMatch(/type ObjectLocals = \{[^}]*post: [^;]*string;/u);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });
});
