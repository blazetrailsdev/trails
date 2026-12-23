import { describe, expect, it } from "vitest";

import { rbInspect } from "@blazetrails/ruby-compat";
import { Crass } from "../../lib/crass.js";
import { Tokenizer } from "../../lib/crass/tokenizer.js";

const bs = "\\";

function specRemnantsLength(input: string): number {
  let i = 0;

  while (i < input.length) {
    const char = input[i];
    i += 1;

    if (char === ")") return i;
    if (!(char === bs && input[i] !== "\n")) continue;

    if (i >= input.length) continue;

    if (/[0-9a-fA-F]/.test(input[i])) {
      let count = 0;

      while (count < 6 && i < input.length && /[0-9a-fA-F]/.test(input[i])) {
        i += 1;
        count += 1;
      }

      if (i < input.length && " \t\n".includes(input[i])) i += 1;
    } else {
      i += 1;
    }
  }

  return i;
}

function* repeatedPermutation(alphabet: string[], length: number): Generator<string[]> {
  if (length === 0) {
    yield [];
    return;
  }
  for (const char of alphabet) {
    for (const chars of repeatedPermutation(alphabet, length - 1)) yield [char, ...chars];
  }
}

const tokens = (css: string) => Tokenizer.tokenize(css).map((t) => [t.node, t.raw]);

describe("Crass::Tokenizer bad URL handling", () => {
  it("should terminate at ) after an escaped backslash", () => {
    expect(tokens(`url(x"${bs.repeat(2)})after`)).toEqual([
      ["bad_url", `url(x"${bs.repeat(2)})`],
      ["ident", "after"],
    ]);
  });

  it("should terminate at ) after an even run of backslashes", () => {
    expect(tokens(`url(x"${bs.repeat(4)})after`)).toEqual([
      ["bad_url", `url(x"${bs.repeat(4)})`],
      ["ident", "after"],
    ]);
  });

  it("should not terminate at an escaped )", () => {
    expect(tokens(`url(x"${bs})after`)).toEqual([["bad_url", `url(x"${bs})after`]]);

    expect(tokens(`url(x"${bs.repeat(3)})after`)).toEqual([
      ["bad_url", `url(x"${bs.repeat(3)})after`],
    ]);
  });

  it("should terminate at ) after a hex escape", () => {
    expect(tokens(`url(x"${bs}5c)after`)).toEqual([
      ["bad_url", `url(x"${bs}5c)`],
      ["ident", "after"],
    ]);
  });

  it("should decode hex escapes of at most six digits plus one whitespace", () => {
    for (const [escape, value] of Object.entries({
      "00005c5)": `x${bs}5`,
      "00005c\t)": `x${bs}`,
      "5c\t)": `x${bs}`,
      "5c )": `x${bs}`,
      "5c\n)": `x${bs}`,
    })) {
      const token = Tokenizer.tokenize(`url(x"${bs}${escape}`)[0];

      expect(token.node).toEqual("bad_url");
      expect(token.value, `escape ${rbInspect(escape)}`).toEqual(value);
    }
  });

  it("should terminate at ) after an escaped backslash regardless of what caused the bad URL", () => {
    for (const trigger of ['"', "'", "(", " b", "\u0001", `${bs}\n`]) {
      const prefix = `url(a${trigger}${bs.repeat(2)})`;

      expect(tokens(`${prefix}after`), `bad URL triggered by ${rbInspect(trigger)}`).toEqual([
        ["bad_url", prefix],
        ["ident", "after"],
      ]);
    }
  });

  it("should not swallow the rest of a declaration list", () => {
    const tree = Crass.parseProperties(`color:[url(x"${bs.repeat(2)})]; position:fixed`);
    const properties = tree.filter((node) => node.node === "property");

    expect(properties.map((node) => node.name)).toEqual(["color", "position"]);
  });

  it("should not swallow subsequent rules in a stylesheet", () => {
    const tree = Crass.parse(`a url(x"${bs.repeat(2)}){} b{color:red}`);
    const rules = tree.filter((node) => node.node === "style_rule");

    expect(rules.map((node) => node.selector.value)).toEqual([`a url(x"${bs.repeat(2)})`, "b"]);
  });

  it("should round-trip affected input unchanged when stringified", () => {
    for (const css of [
      `color:[url(x"${bs.repeat(2)})]; position:fixed`,
      `width:calc(url(x"${bs.repeat(2)})); position:fixed; x:))`,
    ]) {
      expect(Crass.Parser.stringify(Crass.parseProperties(css))).toEqual(css);
    }

    const css = `a url(x"${bs.repeat(2)}){} @import url(https://example.com/x.css); b){color:red}`;
    expect(Crass.Parser.stringify(Crass.parse(css))).toEqual(css);
  });

  it("should terminate exactly where the spec says for all short inputs", () => {
    const alphabet = [bs, ")", "a", "\n", "5", " ", "c"];
    const prefix = 'url(x"';
    const mismatches: string[] = [];

    for (let length = 0; length <= 5; length++) {
      for (const chars of repeatedPermutation(alphabet, length)) {
        const remnants = chars.join("");
        const actual = Tokenizer.tokenize(prefix + remnants)[0].raw;
        const expected = prefix + remnants.slice(0, specRemnantsLength(remnants));

        if (actual !== expected) mismatches.push(remnants);
      }
    }

    expect(mismatches.slice(0, 10), `${mismatches.length} inputs mismatched`).toHaveLength(0);
  });
});
