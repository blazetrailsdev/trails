import { describe, expect, it } from "vitest";
import { Generator } from "../../lib/lines/generator.js";
import { Lines } from "../../lib/lines/lines.js";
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

describe("Lines.dump", () => {
  it("takes a Map or an object with toHash", () => {
    expect(Lines.dump(new Map([["a", 1]]))).toEqual("a=1");
    class Attributes {
      toHash(): Record<string, unknown> {
        return { a: 1 };
      }
    }
    expect(Lines.dump(new Attributes())).toEqual("a=1");
  });
});
