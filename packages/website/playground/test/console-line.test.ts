import { describe, expect, it, vi } from "vitest";
import { consoleLine } from "@blazetrails/browser-runtime/modules.ts";

vi.mock("virtual:trails-package-urls", () => ({ default: {} }));

function console() {
  const scope: Record<string, unknown> = {};
  return (code: string): Promise<unknown> =>
    new Function("__scope", `return ${consoleLine(code)}`)(scope);
}

describe("consoleLine", () => {
  it("answers a single expression", async () => {
    expect(await console()("1 + 2")).toBe(3);
  });

  it("answers the last expression statement of a block, awaited", async () => {
    const run = console();
    expect(
      await run("const t = { errors: ['x'] }; [await Promise.resolve(true), t.errors]"),
    ).toEqual([true, ["x"]]);
  });

  it("keeps top-level declarations for the next input", async () => {
    const run = console();
    await run(
      "const t: { n: number } = { n: 1 }; let { n: u } = t; function f() { return 2 } class K {}",
    );
    expect(await run("[t.n, u, f(), new K() instanceof K]")).toEqual([1, 1, 2, true]);
  });

  it("keeps a function or class entered alone", async () => {
    const run = console();
    await run("function f() { return 2 }");
    await run("class K {}");
    expect(await run("[f(), new K() instanceof K]")).toEqual([2, true]);
  });

  it("keeps a reassigned binding", async () => {
    const run = console();
    await run("let n = 1");
    await run("n = 5");
    await run("n++");
    expect(await run("n")).toBe(6);
  });

  it("keeps a top-level const constant", async () => {
    const run = console();
    await run("const x = 1");
    await expect(run("x = 2")).rejects.toThrow(new TypeError("Assignment to constant variable."));
    expect(await run("x")).toBe(1);
  });

  it("refuses to redeclare a kept const or let", async () => {
    const run = console();
    await run("const x = 1; let y = 2");
    await expect(run("const x = 3")).rejects.toThrow(
      new SyntaxError("Identifier 'x' has already been declared"),
    );
    await expect(run("let y = 3")).rejects.toThrow(
      new SyntaxError("Identifier 'y' has already been declared"),
    );
    expect(await run("[x, y]")).toEqual([1, 2]);
    for (const line of ["var x = 3", "function x() {}", "class x {}"]) {
      await expect(run(line)).rejects.toThrow(
        new SyntaxError("Identifier 'x' has already been declared"),
      );
    }
  });

  it("forgets a lexical binding the failed input dropped", async () => {
    const run = console();
    await expect(run("let z; nope()")).rejects.toThrow(ReferenceError);
    expect(await run("let z = 1; z")).toBe(1);
  });

  it("does not keep a declaration whose initializer threw", async () => {
    const run = console();
    await expect(run("const boom = (() => { throw new Error('x') })()")).rejects.toThrow("x");
    await expect(run("boom")).rejects.toThrow(ReferenceError);
  });

  it("runs lines that end without semicolons", async () => {
    expect(await console()("Math.abs(1)\nconst x = 2\nx")).toBe(2);
    expect(await console()("let f = () => 2\nf()\nconst y = 3\ny")).toBe(3);
  });

  it("hoists a function declaration above its first call", async () => {
    expect(await console()("f(); function f() { return 1 }\nf()")).toBe(1);
    expect(await console()("const g = () => 0\ng()\nfunction f() {}\n[1].forEach(f)\n2")).toBe(2);
    expect(await console()("let a = 1\nMath.abs(a)\nfunction f() {}\n(a = 3)\na")).toBe(3);
  });

  it("keeps a top-level return", async () => {
    expect(await console()("const a = 4; return a * 2")).toBe(8);
  });
});
