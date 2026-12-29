import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";

import { Parser } from "./parser.js";
import { Scanner } from "./scanner.js";
import { TokenScanner } from "./token-scanner.js";
import { Tokenizer } from "./tokenizer.js";
import type { Node, TokenizerOptions } from "./tokenizer.js";

export { Parser } from "./parser.js";
export { Scanner } from "./scanner.js";
export { TokenScanner } from "./token-scanner.js";
export { Tokenizer } from "./tokenizer.js";
export type { Node, TokenizerOptions } from "./tokenizer.js";

export const Crass = {
  parse(input: string | null, options: TokenizerOptions = {}): Node[] {
    return Parser.parseStylesheet(input, options);
  },
  parseProperties(input: string, options: TokenizerOptions = {}): Node[] {
    return Parser.parseProperties(input, options);
  },
  Parser,
};
constSet(TopLevel, "Crass", Crass);
constSet(Crass, "Scanner", Scanner);
constSet(Crass, "TokenScanner", TokenScanner);
constSet(Crass, "Tokenizer", Tokenizer);
