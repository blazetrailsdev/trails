import { Hash } from "@blazetrails/ruby-compat/hash";
import { Chronic } from "./namespaces.js";
import { Tag } from "./tag.js";
import type { Token } from "./token.js";
import type { ParseOptions } from "./parser.js";

export class Pointer extends Tag<string> {
  static scan(tokens: Token[], _options: ParseOptions): Token[] {
    for (const token of tokens) {
      let t;
      if ((t = this.scanForAll(token))) token.tag(t);
    }
    return tokens;
  }

  static scanForAll(token: Token): Pointer | null {
    return this.scanFor(
      token,
      this,
      new Hash<RegExp, string>().set(/\bpast\b/, "past").set(/\b(?:future|in)\b/, "future"),
    );
  }

  toString(): string {
    return "pointer-" + String(this.type);
  }
}

Chronic.Pointer = Pointer;
