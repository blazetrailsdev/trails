import { describe, expect, it } from "vitest";
import { Hash } from "@blazetrails/ruby-compat/hash";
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

describe("Lines.load with symbolizeNames", () => {
  it("keeps :foo and foo as two Symbol keys of a Hash", () => {
    const result = Lines.load(":foo=1 foo=2", null, { symbolizeNames: true });
    expect(result).toEqual(
      new Hash<symbol, unknown>().set(Symbol.for(":foo"), 1).set(Symbol.for("foo"), 2),
    );
    expect(Lines.load("", null, { symbolizeNames: true })).toEqual(new Hash());
    expect(Lines.load(":foo=1 foo=2")).toEqual({ ":foo": 1, foo: 2 });
  });

  it("walks the Hash for the proc", () => {
    const seen: unknown[] = [];
    Lines.load("foo=1", (x) => seen.push(x), { symbolizeNames: true });
    expect(seen).toEqual([
      Symbol.for("foo"),
      1,
      new Hash<symbol, unknown>().set(Symbol.for("foo"), 1),
    ]);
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
