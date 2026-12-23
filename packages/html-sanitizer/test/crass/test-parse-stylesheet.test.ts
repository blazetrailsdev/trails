import { describe, expect, it } from "vitest";

import { Parser as CP } from "../../lib/crass/parser.js";
import type { TokenizerOptions } from "../../lib/crass/tokenizer.js";
import { behavesLikeParsingAListOfRules } from "./shared/parse-rules.js";

describe("Crass::Parser", () => {
  describe("#parse_stylesheet", () => {
    const parse = (input: string, options?: TokenizerOptions) => CP.parseStylesheet(input, options);

    behavesLikeParsingAListOfRules(parse);

    it("should not consume a `}` or `{` that follows a `*` in a name when :preserve_hacks is true", () => {
      const tree = parse("a{color:red*}*{position:fixed}", { preserveHacks: true });
      const rules = tree.filter((n) => n.node === "style_rule");

      expect(rules.map((r) => r.selector.value)).toEqual(["a", "*"]);
      expect(
        (rules[1].children as typeof tree).filter((n) => n.node === "property").map((n) => n.name),
      ).toEqual(["position"]);
    });
  });
});
