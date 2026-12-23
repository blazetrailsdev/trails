import { describe } from "vitest";

import { Parser as CP } from "../../lib/crass/parser.js";
import type { TokenizerOptions } from "../../lib/crass/tokenizer.js";
import { behavesLikeParsingAListOfRules } from "./shared/parse-rules.js";

describe("Crass::Parser", () => {
  describe("#parse_rules", () => {
    const parse = (input: string, options?: TokenizerOptions) => CP.parseRules(input, options);

    behavesLikeParsingAListOfRules(parse);
  });
});
