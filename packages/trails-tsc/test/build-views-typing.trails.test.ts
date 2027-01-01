import { afterAll, beforeAll, describe, expect, it } from "vitest";
import ts from "typescript-5";
import * as fs from "node:fs";
import * as path from "node:path";
import { buildViews } from "../lib/build-views.js";

const FILES: Record<string, string> = {
  "app/models/tag.ts": 'export class Tag { name = ""; }',
  "app/controllers/tags-controller.ts": [
    'import type { Tag } from "../models/tag.js";',
    'import { ApplicationController } from "./application-controller.js";',
    "export class TagsController extends ApplicationController {",
    "  declare tag: Tag;",
    "  declare urlFor: Tag;",
    "  show(): void {}",
    "}",
  ].join("\n"),
  "app/controllers/application-controller.ts": "export class ApplicationController {}",
  "app/helpers/tags-helper.ts": [
    'import type { Base } from "@blazetrails/actionview";',
    "export const TagsHelper = { shout };",
    "function shout(this: Base, s: string): string;",
    "function shout(this: Base, n: number, loud: boolean): string;",
    "function shout(this: Base, s: unknown): string { return `${s}`; }",
  ].join("\n"),
  "app/views/layouts/application.html.tse":
    '<% if (typeof tag === "function") { %><%= tag("meta") %><% } %><% if (typeof urlFor === "function") { %><%= urlFor("/") %><% } %><%= tag.nope %>',
  "app/views/tags/show.html.tse":
    '<%= tag.name %><%= this.tag.name %><%= this.shout("a") %><%= tag.nope %>',
  "app/views/tags/_tag.html.tse":
    '<%# locals: (tag:, wide: false) %><%! types: { tag: import("../../models/tag.ts").Tag; wide?: boolean } !%><%= tag.name %><%= tag.nope %>',
  "app/views/tags/_opt.html.tse": "<%# locals: (opt:, tag:, wide: false) %><%= opt %>",
  "app/views/tags/_rest.html.tse": "<%# locals: (opt:, **rest) %><%= opt %>",
  "app/views/tags/strict.html.tse": [
    '<%= render({ partial: "tags/rest", collection: [1], locals: { opt: 1, zip: 1 } }) %>',
    '<%= render({ partial: "tags/opt", collection: [1], locals: { tag: 2, wide: true } }) %>',
    '<%= render({ partial: "tags/opt", collection: [1], as: "tag", locals: { opt: 2 } }) %>',
    '<%= render({ partial: "tags/opt", collection: [1], locals: { wide: true } }) %>',
    '<%= render({ partial: "tags/opt", collection: [1], as: "tag" }) %>',
  ].join("\n"),
  "app/views/tags/single.html.tse": [
    '<%= render({ partial: "tags/opt", locals: { opt: 1, tag: 2 } }) %>',
    '<%= render({ partial: "tags/opt", locals: { opt: 1, tag: 2, wide: true } }) %>',
    '<%= render("tags/opt", { opt: 1, tag: 2, wide: true }) %>',
    '<%= render({ partial: "tags/none" }) %><%= render("tags/none") %>',
  ].join("\n"),
  "app/views/tags/refused.html.tse": [
    '<%= render({ partial: "tags/opt", locals: { opt: 1, tag: 2, zip: 1 } }) %>',
    '<%= render({ partial: "tags/opt", locals: { opt: 1 } }) %>',
    '<%= render("tags/opt", { opt: 1, tag: 2, zip: 1 }) %>',
    '<%= render("tags/opt", { opt: 1 }) %>',
    '<%= render({ partial: "tags/none", locals: { zip: 1 } }) %>',
  ].join("\n"),
  "app/views/tags/_none.html.tse": "<%# locals: () %>x",
  "app/views/tags/index.html.tse": [
    '<%= render({ partial: "tags/tag", collection: [1] }) %>',
    '<%= render({ partial: "tags/tag", collection: [1], locals: { wide: true } }) %>',
    '<%= render({ partial: "tags/tag", collection: [1], as: "tag" }) %>',
    '<%= render({ partial: "tags/tag", locals: { tag: { name: "a" } } }) %>',
    "<% const maybe: number[] | undefined = undefined as any; %>",
    '<%= render({ partial: "tags/tag", collection: maybe }) %>',
    '<% const loaded = await (null as any as import("@blazetrails/activerecord").Relation<any>).load(); %>',
    '<%= render({ partial: "tags/tag", collection: loaded }) %>',
    '<%= render({ partial: "tags/tag", collection: maybe as any }) %>',
    '<%= render({ partial: "tags/tag", collection: [1], locals: { wide: 1 } }) %>',
    '<%= render({ partial: "tags/tag", locals: { tag: 1 } }) %>',
  ].join("\n"),
  "app/views/tags/form.html.tse": [
    '<%= javascriptIncludeTag("app", { type: "module" }) %>',
    '<%= selectTag("kind", optionsForSelect([["A", "a"]], "a")) %>',
    '<%= formWith({ url: "/" }, (f) => { %><%= f.select("kind", ["a"]) %><% }) %>',
    '<%= t("title") %><%= dateSelect("tag", "made_on") %>',
    "<%= missingHelper() %>",
  ].join("\n"),
  "app/views/tags/waits.html.tse": [
    "<% const later = async (n: number) => n; const pick = <T,>(v: T): T => v;",
    "const isStr = (u: unknown): u is string => typeof u === 'string'; const list = <T,>(): T[] => [];",
    "const times = (n: number, block: (i: number) => unknown): string => { block(n); return 'T' };",
    "const g = (n: number) => { times(n, (i) => { %><%= later(i) %><% }); return n }; g(1).toFixed();",
    "const u: unknown = pick<unknown>('a'); if (isStr(u)) { u.length }",
    "const size: number = isStr(u) ? u.length : 0; if (Array.isArray(u)) { u.length }",
    "async function kind(n: number | null): Promise<'a' | 'b'> { if (n === null) return 'b'; %>k<% n.toFixed(); return 'a' }",
    "const both = async () => { %>k<% return 1 }; (await kind(1)).length; (await both()).toFixed();",
    "const p: 'a' | 'b' = pick('a'); const names: string[] = list();",
    "function fail(): never { throw 1 } const m = pick<string | null>('m'); if (!m) fail(); m.length;",
    "function as<T>(v: T | null): asserts v is T {} const w = pick<string | null>('w'); as(w); w.length;",
    "type Check = (v: unknown) => asserts v is string; const check: Check = () => {}; const o: { is: Check } = { is: check };",
    "const y: unknown = pick<unknown>(1); check(y); y.length; const q: unknown = pick<unknown>(1); o.is(q); q.length;",
    "function over(a: number): void; function over(a: unknown): void { void a } over(size);",
    "const xs = (names as (number | string)[]).concat(p satisfies (string)); g(xs.length); g(1).nope %>",
  ].join("\n"),
  "app/views/tags/bodies.html.tse": [
    "<% const later = async <T,>(v: T): Promise<T> => v; const times = (n: number, block: (i: number) => unknown): void => { block(n) };",
    "const g = () => { times(1, (i) => { %><%= later(i) %><% }) }; g(); const list = async <T,>(): Promise<T[]> => [];",
    "const h: () => Promise<'a' | 'b'> = async () => { %>x<% return 'a' }; const k: () => Promise<'a' | 'b'> = async () => { try { return 'a' } catch { return await later('b') } };",
    "const stop: { exit(): never; is(v: unknown): asserts v is string } = null as any; const m: string | null = await later<string | null>('m'); if (!m) stop.exit(); m.length;",
    "async function f(n: string | null, u: unknown) { if (!n) stop.exit(); n.length; stop.is(u); u.length; const xs: number[] = await list(); return xs }",
    "async function* e(n: number) { for await (const x of [later(n)]) yield x.toFixed(); const q: string = await later('q'); yield q; return n } for await (const s of e(1)) { s.length }",
    "async function sw(n: 'a' | 'b'): Promise<string> { switch (n) { case 'a': return 'a'; case 'b': return 'b' } } async function st(): Promise<string> { stop.exit() } void [sw, st];",
    "async function mt(n: 'a' | 'b'): Promise<string> { %>x<% switch (n) { case 'a': return 'a'; case 'b': return 'b' } } void mt; const take = (n: number) => n;",
    "async function* y() { const r: number = yield 'a'; take(yield 'a'); for await (const x of [r]) take(yield x) } void y; async function* z(): AsyncGenerator<number, void, 'p' | 'q'> { const r: 'p' | 'q' = yield 1; void r } void z;",
    "(await f('n', await h())).push(1); (await k()).length.nope %>",
  ].join("\n"),
  "app/views/tags/finally.html.tse": [
    "<% const later = async (n: number) => n; const times = (n: number, block: (i: number) => unknown): void => { block(n) }; const done = (): void => {};",
    "const g = () => { times(1, (i) => { %><%= later(i) %><% }) };",
    "async function f(n: 'a' | 'b'): Promise<string> { try { switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { done() } }",
    "async function w(n: 'a' | 'b'): Promise<string> { try { switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { done(); await later(1); done() } }",
    "async function s(n: 'a' | 'b'): Promise<string> { %>x<% try { switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { done(); %>y<%= n %><% done() } }",
    "const k = { async m(n: 'a' | 'b'): Promise<string> { try { switch (n) { case 'a': return 'a'; case 'b': return 'b' } } catch { return 'c' } finally { g() } } };",
    "function h(n: 'a' | 'b'): string { try { switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { g() } } void [f, w, s, k, h] %>",
  ].join("\n"),
  "app/views/tags/finally-assigned.html.tse": [
    "<% const later = async (n: number) => n; let open = true; const times = (n: number, block: (i: number) => unknown): string => { block(n); return '' }; const done = (): void => {};",
    "const g = () => { times(1, (i) => { %><%= later(i) %><% }) }; g();",
    "class K { async m(n: 'a' | 'b'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { open = false; done() } } async k(n: 'a' | 'b'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { const q = later(1); done() } } }",
    "async function a(n: 'a' | 'b'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { open = false; done() } }",
    "async function b(n: 'a' | 'b'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { const q = later(1); done() } } void [a, b, K] %>",
  ].join("\n"),
  "app/views/tags/finally-blocks.html.tse": [
    "<% const later = async (n: number) => n; let open = true; const times = (n: number, block: (i: number) => unknown): string => { block(n); return '' }; const done = (): void => {};",
    "const g = () => { times(1, (i) => { %><%= later(i) %><% }) }; g();",
    "class K { async m(n: 'a' | 'b'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { await times(1, (i) => { %>x<%= later(i) %><% }); done() } } }",
    "async function a(n: 'a' | 'b'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { times(1, (i) => { %>x<%= later(i) %><% }); done() } }",
    "async function b(n: 'a' | 'b'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { const q = times(1, (i) => { %>x<%= later(i) %><% }); done() } }",
    "async function c(n: 'a' | 'b'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { %><%= times(1, (i) => { %>x<%= later(i) %><% }) %><% open = false; done() } }",
    "async function d(n: 'a' | 'b'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { [1].forEach((i) => { %>x<%= later(i) %><% }); done() } }",
    "async function e(n: 'a' | 'b'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { %><%= later(1) %><% done() } } void [a, b, c, d, e, K] %>",
  ].join("\n"),
  "app/views/tags/finally-blocks-alone.html.tse": [
    "<% const later = async (n: number) => n; let open = true; const times = (n: number, block: (i: number) => unknown): string => { block(n); return '' }; const done = (): void => {};",
    "class K { async m(n: 'a' | 'b'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { await times(1, (i) => { %>x<%= later(i) %><% }); done() } } }",
    "async function a(n: 'a' | 'b'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { times(1, (i) => { %>x<%= later(i) %><% }); done() } }",
    "async function b(n: 'a' | 'b'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { const q = times(1, (i) => { %>x<%= later(i) %><% }); done() } }",
    "async function c(n: 'a' | 'b'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { %><%= times(1, (i) => { %>x<%= later(i) %><% }) %><% open = false; done() } }",
    "async function d(n: 'a' | 'b'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { [1].forEach((i) => { %>x<%= later(i) %><% }); done() } }",
    "async function e(n: 'a' | 'b'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { %><%= later(1) %><% done() } } void [a, b, c, d, e, K] %>",
  ].join("\n"),
  "app/views/tags/finally-no-return.html.tse": [
    "<% const later = async (n: number) => n; let open = true; const times = (n: number, block: (i: number) => unknown): string => { block(n); return '' }; const done = (): void => {};",
    "const g = () => { times(1, (i) => { %><%= later(i) %><% }) }; g();",
    "class K { async m(n: 'a' | 'b' | 'c'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { times(1, (i) => { %>x<%= later(i) %><% }); done() } } }",
    "async function a(n: 'a' | 'b' | 'c'): Promise<string> { try { done(); switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { open = false; done() } } void [a, K] %>",
  ].join("\n"),
  "app/views/tags/no-return.html.tse": [
    "<% const later = async (n: number) => n; const times = (n: number, block: (i: number) => unknown): void => { block(n) }; const done = (): void => {};",
    "const g = () => { times(1, (i) => { %><%= later(i) %><% }) }; g();",
    "async function f(n: 'a' | 'b' | 'c'): Promise<string> { try { switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { done() } }",
    "async function s(n: 'a' | 'b' | 'c'): Promise<string> { %>x<% try { switch (n) { case 'a': return 'a'; case 'b': return 'b' } } finally { done() } } void [f, s] %>",
  ].join("\n"),
  "app/views/tags/answers.html.tse": [
    "<% const later = async <T,>(v: T): Promise<T> => v; const val = <T,>(block: () => T): T => block();",
    "const num = (block: (i: number) => number): number => block(1); const lit = (block: () => 'a' | 'b'): string => block();",
    "const h = val(() => { %>a<%= later(1) %><% return 7 }); h.nope; const s = [num(() => { %>a<%= later(1) %><% return 's' })]; lit(() => { %><%= later(1) %><% return 'a' });",
    "const m = await later<string | null>('m'); const either = (block: () => string | number): void => { block() }; const one = (block: () => { a: number } | { b: number }): void => { block() };",
    "either(() => { %><%= later(1) %><% if (m) return 7; return 's' }); one(() => { %><%= later(1) %><% if (m) return { a: 1 }; return { b: 2 } }); val(() => { %><%= later(1) %><% if (m) return [1]; return ['a'] });",
    "val(() => { %><%= later(1) %><% if (m) return m; return 1 }).nope; const never: 1 = val(() => { %><%= later(1) %><% throw 1 }) %>",
  ].join("\n"),
  "app/views/tags/inner-answers.html.tse": [
    "<% const later = async <T,>(v: T): Promise<T> => v; const val = <T,>(block: () => T): T => block();",
    "const num = (block: (i: number) => number): number => block(1); const lit = (block: () => 'a' | 'b'): string => block();",
    "const k = () => { const h = val(() => { %>a<%= later(1) %><% return 7 }); h.nope; num((i) => { %>a<%= later(1) %><% if (i > 1) return i }); num(() => { %><%= later(1) %><% }); lit(() => { %><%= later(1) %><% return 'a' }) }; k() %>",
  ].join("\n"),
};

describe("buildViews typing against actionview", () => {
  const cwd = fs.mkdtempSync(path.join(__dirname, ".scratch-typing-"));
  let messages: string[] = [];

  beforeAll(async () => {
    for (const [rel, body] of Object.entries(FILES)) {
      fs.mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true });
      fs.writeFileSync(path.join(cwd, rel), body);
    }
    await buildViews({ cwd });
    const views = Object.keys(FILES).filter((rel) => rel.endsWith(".tse"));
    const program = ts.createProgram(
      [
        path.join(cwd, ".trails/template-registry-augmentation.d.ts"),
        ...views.map((rel) => path.join(cwd, `${rel.replace("app/views", ".trails/views")}.ts`)),
      ],
      {
        strict: true,
        noEmit: true,
        skipLibCheck: true,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ESNext,
        paths: { "@blazetrails/*": [path.join(__dirname, "../../*/lib/index.ts")] },
      },
    );
    messages = ts
      .getPreEmitDiagnostics(program)
      .filter((d) => d.file?.fileName.startsWith(cwd))
      .map((d) => {
        const file = path.basename(d.file!.fileName, ".html.tse.ts");
        return `${file}: ${ts.flattenDiagnosticMessageText(d.messageText, "\n").split("\n")[0]}`;
      });
  }, 120_000);

  afterAll(() => fs.rmSync(cwd, { recursive: true, force: true }));

  const reported = (view: string): string[] =>
    messages.filter((message) => message.startsWith(`${view}: `));

  it("reads a controller's assign over the helper of its name", () => {
    expect(reported("show")).toEqual(["show: Property 'nope' does not exist on type 'Tag'."]);
  });

  it("keeps the helper in a layout shared with a controller that has no such assign", () => {
    expect(reported("application")).toEqual([
      "application: Property 'nope' does not exist on type 'Function | Tag'.",
    ]);
  });

  it("types a partial's locals from an app model its types block imports", () => {
    expect(reported("_tag")).toEqual(["_tag: Property 'nope' does not exist on type 'Tag'."]);
    expect(reported("template-registry-augmentation.d.ts")).toEqual([]);
  });

  it("leaves a collection render's own local out of the partial's required locals", () => {
    expect(reported("index")).toHaveLength(2);
    expect(reported("strict")).toHaveLength(2);
  });

  it("accepts a strict partial's declared locals and rejects an unknown or missing one", () => {
    expect(reported("single")).toEqual([]);
    expect(reported("refused")).toHaveLength(5);
  });

  it("types the asset, select and form builder helpers of a resolved view", () => {
    expect(reported("form")).toEqual(["form: This expression is not callable."]);
  });

  it("types a tag's code as written where a statement waits for a function's block", () => {
    expect(reported("waits")).toEqual(["waits: Property 'nope' does not exist on type 'number'."]);
  });

  it("types an async function's body as written where it waits for a function's block", () => {
    expect(reported("bodies")).toEqual([
      "bodies: Property 'nope' does not exist on type 'number'.",
    ]);
  });

  it("reads an exhaustive switch in an author's own try/finally as the end of a function", () => {
    expect(reported("finally")).toEqual([]);
  });

  it("reads an assignment in an author's own finally as plain TypeScript does", () => {
    expect(reported("finally-assigned")).toEqual([]);
  });

  it("reads a block helper's call in an author's own finally as a plain call", () => {
    expect(reported("finally-blocks")).toEqual([]);
    expect(reported("finally-blocks-alone")).toEqual([]);
  });

  it("reports a function that lacks a final return in an author's own try/finally", () => {
    const message = "Function lacks ending return statement and return type does not include";
    expect(reported("no-return")).toEqual([
      `no-return: ${message} 'undefined'.`,
      `no-return: ${message} 'undefined'.`,
    ]);
    expect(reported("finally-no-return")).toEqual([
      `finally-no-return: ${message} 'undefined'.`,
      `finally-no-return: ${message} 'undefined'.`,
    ]);
  });

  it("types what a tracked block answers", () => {
    expect(reported("answers")).toEqual([
      "answers: Property 'nope' does not exist on type 'number'.",
      "answers: Argument of type '() => string' is not assignable to parameter of type '(i: number) => number'.",
      "answers: Property 'nope' does not exist on type 'string | number'.",
    ]);
    expect(reported("inner-answers")).toEqual([
      "inner-answers: Property 'nope' does not exist on type 'number'.",
      "inner-answers: Argument of type '(i: number) => number | undefined' is not assignable to parameter of type '(i: number) => number'.",
      "inner-answers: Argument of type '() => void' is not assignable to parameter of type '(i: number) => number'.",
    ]);
  });
});
