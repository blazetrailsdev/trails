import { describe, expect, it } from "vitest";
import { compileJs } from "../lib/emit-js.js";

const code = (src: string) => compileJs(src, { async: true }).code;

async function run(src: string, scope: Record<string, unknown>): Promise<string> {
  const body = code(src).replace(/^export default /m, "return ");
  const names = Object.keys(scope);
  const render = new Function(...names, body)(...names.map((n) => scope[n])) as (
    context: unknown,
    locals: unknown,
  ) => Promise<{ toString(): string }>;
  let out = "";
  const outputBuffer = {
    safeAppend: (v: unknown) => (out += String(v)),
    append: (v: unknown) => (out += String(v)),
    safeExprAppend: (v: unknown) => (out += String(v)),
  };
  await render({ outputBuffer }, {});
  return out;
}

describe("awaited <% %> block helpers", () => {
  it("awaits a capture helper that opens a block, and makes its block async", () => {
    expect(code('<% contentFor("s", () => { %>x<% }) %>')).toContain(
      'await contentFor("s", async () => {',
    );
    expect(code("<% await cache(k, {}, () => { %>x<% }) %>")).toContain(
      "await cache(k, {}, async () => {",
    );
  });

  it("awaits a context. or this. receiver's capture helper", () => {
    expect(code('<% context.contentFor("s", () => { %>x<% }) %>')).toContain(
      'await context.contentFor("s", async () => {',
    );
    expect(code('<% this.provide("s", () => { %>x<% }) %>')).toContain(
      'await this.provide("s", async () => {',
    );
  });

  it("leaves a synchronous helper's block synchronous and in order", async () => {
    const times = (n: number, fn: (i: number) => void) => {
      for (let i = 0; i < n; i++) fn(i);
    };
    expect(code("<% times(2, (i) => { %>x<% }) %>")).toContain("times(2, (i) => {");
    expect(await run("<% times(2, (i) => { %><li><%= i %></li><% }) %>END", { times })).toBe(
      "<li>0</li><li>1</li>END",
    );
  });

  it("leaves a chained call's block alone", async () => {
    const entries = (a: unknown[]) => a;
    expect(
      await run("<% entries([0, 1]).forEach((i) => { %><li><%= i %></li><% }) %>END", { entries }),
    ).toBe("<li>0</li><li>1</li>END");
    expect(code("<% cache(k).forEach((i) => { %>x<% }) %>")).not.toContain("await cache");
  });

  it("compiles a function block", () => {
    expect(() => code("<% times(2, function (i) { %>x<% }) %>")).not.toThrow();
    expect(() => code('<% contentFor("s", function () { %>x<% }) %>')).not.toThrow();
  });

  it("awaits a capture helper's function block as an async function, once", () => {
    expect(code('<% contentFor("s", function () { %>x<% }) %>')).toContain(
      'await contentFor("s", async function () {',
    );
    expect(code('<% contentFor("s", async function () { %>x<% }) %>')).toContain(
      'await contentFor("s", async function () {',
    );
    expect(code("<% await capture(async function () { %>x<% }) %>")).not.toContain("async async");
  });

  it("skips parentheses inside a string when finding the block's call", () => {
    expect(code('<% contentFor("a)", () => { %>x<% }) %>')).toContain(
      'await contentFor("a)", async () => {',
    );
  });

  it("awaits a whole-statement call that opens no block", () => {
    expect(code('<% provide("t", "v") %>')).toContain('await provide("t", "v")');
    expect(code('<% provide("t", "v") // note %>')).toContain('await provide("t", "v")');
    expect(code("<% turboExemptsPageFromCache() %>")).toContain(
      "await turboExemptsPageFromCache()",
    );
    expect(code('<% provide("a", 1); provide("b", 2) %>')).toContain(
      'await provide("a", 1); await provide("b", 2)',
    );
    expect(code("<% const a = f() %>")).not.toContain("await");
    expect(code("<% f().g = 1 %>")).not.toContain("await");
  });

  it("orders a whole-statement async call's output before what follows", async () => {
    const provide = async () => {
      await Promise.resolve();
    };
    expect(await run("<% provide() %>A<%= 1 %>", { provide })).toBe("A1");
  });
});
