import { describe, expect, it } from "vitest";
import { Generator } from "../../lib/lines/generator.js";
import { Parser } from "../../lib/lines/parser.js";

describe("Lines whitespace", () => {
  it("does not quote a value for whitespace Ruby's \\s leaves out", () => {
    expect(Generator.generate({ x: "a\u00a0b" })).toEqual("x=a\u00a0b");
    expect(Generator.generate({ x: "a\vb" })).toEqual("x='a\\vb'");
  });

  it("does not split a literal at whitespace Ruby's \\s leaves out", () => {
    expect(Parser.parse("x=a\u00a0b y=1")).toEqual({ x: "a\u00a0b", y: 1 });
  });
});
