import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { jsRegexp } from "../lib/js-regexp.js";

const hasRuby = spawnSync("ruby", ["-e", "exit RUBY_VERSION >= '3.3'"]).status === 0;

const PLAIN = String.raw`^a$ \n^ a.b a\Z \A\h{2}\H?\z \bé a\b a\B \A(?<year>\d+)/(?:\#|\@)\z \A[^\s,]+\z \A.\z \A[\s\S]\z \A[^\S\n]b \A[\H]\z \A[^\Hf]f`;
const PATTERNS = [
  ...PLAIN.split(" ").map((source) => [source, ""]),
  ["\\A[\\w+\\-.]+@[a-z\\d\\-.]+\\.[a-z]+\\z", "i"],
  ["a.b", "m"],
  ["a \\s [\\s#] # a comment\n b", "x"],
];

const LINES =
  "a |a\n|b\na\nb|a\n\n|a\rb|a\nb|a  b|a\t#b|é|aé|a²|a٣|a½|a①|ab|0f|0fg|12/#|12/@|a,b|a\u00a0b|😀|A.b+c@d-e.ORG|x\nA@b.c";
const TEXTS = LINES.split("|");

const MATCH = `require "json"
patterns, texts = JSON.parse($stdin.read)
puts JSON.generate(patterns.map { |source, options|
  flags = { "i" => 1, "x" => 2, "m" => 4 }
  regexp = Regexp.new(source, options.chars.sum { |option| flags[option] })
  texts.map { |text| regexp.match?(text) }
})`;

const compile = (literal: string) => {
  const [, source, flags] = /^\/([^]*)\/(\w*)$/.exec(literal)!;
  return new RegExp(source, flags);
};

describe("jsRegexp", () => {
  it.runIf(hasRuby)("matches what the Ruby regexp matches", () => {
    const { stdout } = spawnSync("ruby", ["-Ku", "-EUTF-8", "-e", MATCH], {
      input: JSON.stringify([PATTERNS, TEXTS]),
      encoding: "utf8",
    });
    const port = PATTERNS.map(([source, options]) => {
      const regexp = compile(jsRegexp(source, options)!);
      return TEXTS.map((text) => regexp.test(text));
    });
    expect(port).toEqual(JSON.parse(stdout));
  });

  it("has no form for a construct JS lacks", () => {
    const sources = String.raw`(?>a) a++ \Ga (a)\1 (?<a>.)\k<a> [[:alpha:]] [a-z&&[^b]] (?i:a) []a] \p{^Lu} a{,2} (?<a`;
    for (const source of sources.split(" ")) {
      expect([source, jsRegexp(source, "")]).toEqual([source, null]);
    }
    expect(jsRegexp("\\p{Lu}", "i")).toBeNull();
  });
});
