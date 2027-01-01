import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { rtest } from "@blazetrails/ruby-compat/object";
import { b } from "@blazetrails/ruby-compat/string/b";
import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";
import { forceEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { stringValue, strlen } from "@blazetrails/ruby-compat/string/support";

import { TokenScanner } from "./token-scanner.js";
import { Tokenizer, type Node, type TokenizerOptions } from "./tokenizer.js";

export interface StringifyOptions {
  excludeComments?: boolean;
}

type Kind = string | null;

interface StringBuffer {
  pieces: string[];
  bytesize: number;
}

interface StringifyState {
  kind?: Kind;
  raw?: string;
  end?: number | null;
  edited?: boolean;
  uEnd?: number;
  hexEscape?: boolean;
  danglingEscape?: boolean;
  rangeTail?: boolean;
}

export class Parser {
  static readonly BLOCK_END_TOKENS: Readonly<Record<string, string>> = {
    "{": "}",
    "[": "]",
    "(": ")",
  };

  static readonly DEFAULT_MAXIMUM_DEPTH = 25;

  static readonly IDENT_LIKE_FUSING_KINDS: readonly string[] = [
    "bad_url",
    "cdc",
    "dimension",
    "function",
    "ident",
    "number",
    "percentage",
    "url",
    "-",
  ];

  static readonly FUSING_TOKEN_KINDS: ReadonlyMap<string, readonly Kind[]> = new Map([
    ["at_keyword", Parser.IDENT_LIKE_FUSING_KINDS],
    ["dimension", Parser.IDENT_LIKE_FUSING_KINDS],
    ["hash", Parser.IDENT_LIKE_FUSING_KINDS],
    ["ident", [...Parser.IDENT_LIKE_FUSING_KINDS, "("]],
    [
      "number",
      ["bad_url", "cdc", "dimension", "function", "ident", "number", "percentage", "url", "%"],
    ],
    ["dashdash", [...Parser.IDENT_LIKE_FUSING_KINDS, "(", ">"]],
    ["unicode_range", [...Parser.IDENT_LIKE_FUSING_KINDS, "%", "(", "?"]],
    ["u", [...Parser.IDENT_LIKE_FUSING_KINDS, "(", "+"]],
    ["u+", ["dimension", "function", "ident", "number", "percentage", "?"]],
    ["<", ["!"]],
    ["<!", ["cdc", "function", "ident"]],
    ["#", Parser.IDENT_LIKE_FUSING_KINDS],
    ["+", ["dimension", "number", "percentage"]],
    ["-", Parser.IDENT_LIKE_FUSING_KINDS],
    [".", ["dimension", "number", "percentage"]],
    ["/", ["*"]],
    ["@", ["bad_url", "cdc", "function", "ident", "url", "-"]],
    ["$", ["="]],
    ["^", ["="]],
    ["|", ["=", "|"]],
    ["~", ["="]],
    ["*", ["=", "bad_url", "function", "ident", "url"]],
  ]);

  static readonly NO_TOKEN_KINDS: readonly [Kind, Kind] = [null, null];

  static readonly RE_NAME_CODE_POINT =
    /[-0-9A-Z_a-z\u00b7\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u037d\u037f-\u1fff\u200c-\u200d\u203f\u2040\u2070-\u218f\u2c00-\u2fef\u3001-\ud7ff\uf900-\ufdcf\ufdf0-\ufffd\u{10000}-\u{10ffff}]/u;

  static readonly RE_U = /(?:[Uu]|\\[Uu]|\\0{0,4}[57]5[ \t\n]?)/;

  static readonly RE_UNICODE_RANGE_PREFIX = new RegExp(
    `${Parser.RE_U.source}(?=\\+|$)[-+?0-9A-Fa-f]*$`,
  );

  static readonly TOKEN_TYPE_KINDS: ReadonlyMap<string, readonly [Kind, Kind]> = new Map([
    ["(", ["(", null]],
    ["at_keyword", [null, "at_keyword"]],
    ["bad_string", [null, "bad_string"]],
    ["bad_url", ["bad_url", null]],
    ["cdc", ["cdc", null]],
    ["dimension", ["dimension", "dimension"]],
    ["function", ["function", null]],
    ["hash", [null, "hash"]],
    ["ident", ["ident", "ident"]],
    ["number", ["number", "number"]],
    ["percentage", ["percentage", null]],
    ["unicode_range", ["ident", "unicode_range"]],
    ["url", ["url", null]],
    ["whitespace", ["whitespace", null]],
  ]);

  static readonly TRAILING_BACKSLASH = /(?<!\\)(?:\\\\)*\\$/;

  static readonly TRAILING_HEX_ESCAPE = /(?<!\\)(?:\\\\)*\\[0-9A-Fa-f]{1,6}$/;

  static parseProperties(
    input: string | Iterable<Node> | null | undefined,
    options: TokenizerOptions = {},
  ): Node[] {
    return new Parser(input, options).parseProperties();
  }

  static parseRules(
    input: string | Iterable<Node> | null | undefined,
    options: TokenizerOptions = {},
  ): Node[] {
    const parser = new Parser(input, options);
    const rules = parser.consumeRules();

    return rules.map((rule) => {
      if (rule.node === "qualified_rule") {
        return parser.createStyleRule(rule);
      } else {
        return rule;
      }
    });
  }

  static parseStylesheet(
    input: string | Iterable<Node> | null,
    options: TokenizerOptions = {},
  ): Node[] {
    const parser = new Parser(input, options);
    const rules = parser.consumeRules({ topLevel: true });

    return rules.map((rule) => {
      if (rule.node === "qualified_rule") {
        return parser.createStyleRule(rule);
      } else {
        return rule;
      }
    });
  }

  static stringify(nodes: Node | null | (Node | null)[], options: StringifyOptions = {}): string {
    const string: StringBuffer = { pieces: [], bytesize: 0 };
    const state: StringifyState = {};

    this.stringifyNodes(nodes, options, string, state);

    if (state.kind === "bad_string" || state.kind === "\\") {
      this.appendSeparator(string, "\n");
    }

    return string.pieces.join("");
  }

  /** @internal */
  private static appendSeparator(string: StringBuffer, separator: string): void {
    string.pieces.push(separator);
    string.bytesize += rbStrBytesize(separator);
  }

  /** @internal */
  private static escapeName(name: string): string {
    name = this.utf8(name);
    let escaped: string;

    if (/^(?:-?[A-Za-z_]|--)[-0-9A-Za-z_]*$/.test(name)) {
      escaped = name;
    } else {
      escaped = this.escapeNameCodePoints(name);
    }

    return escaped;
  }

  /** @internal */
  private static escapeNameCodePoints(name: string): string {
    let escaped = "";

    for (const [index, char] of [...name].entries()) {
      if (char === "\0") {
        escaped += "\ufffd";
      } else if (
        // eslint-disable-next-line no-control-regex
        /[\u0001-\u001f\u007f]/.test(char) ||
        (index === 0 && /[0-9]/.test(char)) ||
        (index === 1 && /[0-9]/.test(char) && name[0] === "-")
      ) {
        escaped += `\\${char.codePointAt(0)!.toString(16)} `;
      } else if (index === 0 && char === "-" && name.length === 1) {
        escaped += "\\-";
      } else if (Parser.RE_NAME_CODE_POINT.test(char)) {
        escaped += char;
      } else {
        escaped += "\\" + char;
      }
    }

    return escaped;
  }

  /** @internal */
  private static isRangeFuses(string: StringBuffer, text: string): boolean {
    let bytes = b("");

    for (let index = string.pieces.length - 1; index >= 0 && bytes.length < 64; index--) {
      bytes = Uint8Array.from([...b(string.pieces[index].slice(-65)), ...bytes]);
    }

    let tail = this.utf8(forceEncoding(bytes.slice(-64), Encoding.UTF_8));
    if (tail.length > 15) tail = tail.slice(-15);

    const match = Parser.RE_UNICODE_RANGE_PREFIX.exec(tail);
    if (match === null) return false;

    const prefix = match[0].replace(new RegExp(`^${Parser.RE_U.source}`), "U");
    const tokenizer = new Tokenizer(prefix + text, { preserveComments: true, unicodeRanges: true });

    let length = 0;
    let token: Node | null = null;

    while (length < prefix.length && (token = tokenizer.consume()) !== null) {
      length += token.raw.length;
    }

    if (length !== prefix.length) return true;

    return text.startsWith("+") && token !== null && (token.raw === "u" || token.raw === "U");
  }

  /** @internal */
  private static stringFor(_string: StringBuffer, value: unknown): string {
    if (typeof value === "string") {
      return value;
    } else if (Number.isInteger(value)) {
      return String.fromCodePoint(value as number);
    } else {
      return stringValue(value);
    }
  }

  /** @internal */
  private static stringifyNodes(
    nodes: Node | null | (Node | null)[],
    options: StringifyOptions,
    string: StringBuffer,
    state: StringifyState,
  ): void {
    if (!Array.isArray(nodes)) nodes = [nodes];

    for (const node of nodes) {
      if (node == null) continue;

      switch (node.node) {
        case "at_rule": {
          let keyword: Node | null = node.tokens?.[0] ?? null;

          if (!(keyword !== null && keyword.node === "at_keyword" && keyword.value === node.name)) {
            keyword = null;
          }

          const name = this.stringFor(string, node.name);

          this.stringifyToken(
            string,
            state,
            "@" + this.escapeName(name),
            null,
            "at_keyword",
            keyword,
          );

          this.stringifyNodes(node.prelude, options, string, state);

          if (node.block != null) {
            this.stringifyToken(string, state, "{", null, null);
            this.stringifyNodes(node.block, options, string, state);
            this.stringifyToken(string, state, "}", null, null);
          } else {
            this.stringifyToken(string, state, ";", null, null);
          }
          break;
        }

        case "comment":
          if (!rtest(options.excludeComments)) {
            this.stringifyToken(string, state, node.raw, null, null, node);
          }
          break;

        case "simple_block": {
          let opening: Node | null = node.tokens?.[0] ?? null;
          if (!(opening !== null && opening.raw === node.start)) opening = null;

          this.stringifyToken(string, state, node.start, node.start, null, opening);
          this.stringifyNodes(node.value, options, string, state);
          this.stringifyToken(string, state, node.end, null, null);
          break;
        }

        case "style_rule":
          this.stringifyNodes(node.selector.tokens, options, string, state);
          this.stringifyToken(string, state, "{", null, null);
          this.stringifyNodes(node.children, options, string, state);
          this.stringifyToken(string, state, "}", null, null);
          break;

        default:
          if ("raw" in node) {
            let raw = node.raw;
            if (typeof raw !== "string") raw = this.stringFor(string, raw);

            const text = this.utf8(raw);
            const [first, last] = this.tokenKinds(node, text);

            this.stringifyToken(string, state, raw, first, last, node, text);
          } else if ("tokens" in node) {
            this.stringifyNodes(node.tokens, options, string, state);
          }
      }
    }
  }

  /** @internal */
  private static stringifyToken(
    string: StringBuffer,
    state: StringifyState,
    raw: string,
    first: Kind,
    last: Kind,
    source: Node | null = null,
    text: string | null = null,
  ): void {
    if (typeof raw !== "string") raw = this.stringFor(string, raw);

    if (raw === "") return;

    text ??= this.utf8(raw);
    const previous = state.kind ?? null;
    let separate = false;
    let followers: readonly Kind[] | undefined;

    const edited =
      source !== null && source.node === "delim" && "value" in source && source.value !== text;

    const adjacent =
      !edited && !state.edited && source !== null && source.pos != null && state.end === source.pos;

    if (state.danglingEscape) {
      this.appendSeparator(string, "fffd ");
      state.raw += "fffd ";
    }

    if (previous === "bad_string" || previous === "\\") {
      if (!text.startsWith("\n")) {
        this.appendSeparator(string, "\n");
        separate = true;
      }
    } else if (first === null) {
      separate = false;
    } else if (state.hexEscape && first === "whitespace") {
      this.appendSeparator(string, "/**/");
      separate = true;
    } else if (
      !adjacent &&
      state.uEnd != null &&
      string.bytesize - state.uEnd < 64 &&
      /^[-+?0-9A-Fa-f]/.test(text) &&
      this.isRangeFuses(string, text)
    ) {
      this.appendSeparator(string, "/**/");
      separate = true;
    } else if (
      (previous !== null &&
        (followers = Parser.FUSING_TOKEN_KINDS.get(previous)) !== undefined &&
        followers.includes(first)) ||
      (state.rangeTail && Parser.FUSING_TOKEN_KINDS.get("unicode_range")!.includes(first))
    ) {
      const signed =
        (first === "number" || first === "dimension" || first === "percentage") &&
        (text.startsWith("+") || text.startsWith("-"));

      if (previous === "<!") {
        separate = text.startsWith("--");
      } else if (
        adjacent ||
        (signed &&
          !state.rangeTail &&
          (previous === "dimension" || previous === "ident" || previous === "number"))
      ) {
        const prefix = state.raw!;

        if (!(previous === "number" && signed)) {
          const hack = prefix.length > 1 && prefix.startsWith("*");
          const token = new Tokenizer(prefix + text, {
            preserveHacks: hack,
            unicodeRanges: previous === "unicode_range",
          }).consume();

          separate = token === null || token.raw !== prefix;
        }
      } else {
        separate = true;
      }

      if (separate) this.appendSeparator(string, "/**/");
    }

    string.pieces.push(raw);
    string.bytesize += rbStrBytesize(raw);

    const pos = source?.pos;
    const original = source?.raw;

    state.end =
      typeof pos === "number" && typeof original === "string" ? pos + strlen(original) : null;

    state.raw = text;
    state.edited = edited;

    if (/[Uu\\]/.test(text)) state.uEnd = string.bytesize;

    if (last !== null && text.includes("\\")) {
      state.hexEscape = Parser.TRAILING_HEX_ESCAPE.test(text);
      state.danglingEscape = last !== "\\" && Parser.TRAILING_BACKSLASH.test(text);
    } else {
      state.hexEscape = state.danglingEscape = false;
    }

    state.rangeTail =
      last === "unicode_range" ||
      (state.rangeTail &&
        !separate &&
        (first === "dimension" || first === "ident" || first === "number" || first === "-"));

    if (separate) {
      state.kind = last;
    } else if (last === "!" && previous === "<") {
      state.kind = "<!";
    } else if (last === "+" && previous === "u") {
      state.kind = "u+";
    } else {
      state.kind = last;
    }
  }

  /** @internal */
  private static tokenKinds(token: Node, raw: string): readonly [Kind, Kind] {
    const type = token.node;
    let kinds: readonly [Kind, Kind];

    switch (type) {
      case "column":
      case "dash_match":
      case "delim":
      case "include_match":
      case "prefix_match":
      case "substring_match":
      case "suffix_match":
        kinds = [raw[0] ?? null, raw.at(-1) ?? null];
        break;

      default:
        kinds = Parser.TOKEN_TYPE_KINDS.get(type) ?? Parser.NO_TOKEN_KINDS;
    }

    if (type !== "delim" && raw.startsWith("*")) {
      return ["*", kinds[1]];
    } else if (type === "ident" && raw === "--") {
      return [kinds[0], "dashdash"];
    } else if (type === "ident" && (token.value === "u" || token.value === "U")) {
      return [kinds[0], "u"];
    } else {
      return kinds;
    }
  }

  /** @internal */
  private static utf8(string: string | Uint8Array): string {
    if (typeof string !== "string") {
      return new TextDecoder("utf-8", { ignoreBOM: true }).decode(string);
    }

    return string.replace(/\p{Cs}/gu, "\ufffd");
  }

  readonly tokens: TokenScanner;

  private _depth: number;
  private _maximumDepth: number;

  constructor(input: string | Iterable<Node> | null | undefined, options: TokenizerOptions = {}) {
    if (input == null || typeof input === "string") {
      input = Tokenizer.tokenize(input, options);
    }

    this._depth = 0;
    this._maximumDepth = rtest(options.maximumDepth)
      ? options.maximumDepth
      : Parser.DEFAULT_MAXIMUM_DEPTH;
    this.tokens = new TokenScanner(input);
  }

  consumeAtRule(input: TokenScanner = this.tokens): Node {
    const rule: Record<string, Node[string]> = {};

    rule.tokens = input.collect(() => {
      rule.name = input.consume()!.value;
      rule.prelude = [];

      let token: Node | null;
      while ((token = input.consume())) {
        const node = token.node;

        if (node === "comment") {
          continue;
        } else if (node === "semicolon") {
          break;
        } else if (node === "{") {
          rule.block = this.consumeSimpleBlock(input).value;
          break;
        } else if (node === "simple_block" && token.start === "{") {
          rule.block = token.value;
          break;
        } else {
          input.reconsume();
          rule.prelude.push(this.consumeComponentValue(input));
        }
      }
    });

    return this.createNode("at_rule", rule);
  }

  consumeComponentValue(input: TokenScanner = this.tokens): Node | null {
    const token = input.consume();
    if (token == null) return null;

    switch (token.node) {
      case "{":
      case "[":
      case "(":
        return this.consumeSimpleBlock(input);

      case "function":
        if ("name" in token) {
          return token;
        } else {
          return this.consumeFunction(input);
        }

      default:
        return token;
    }
  }

  consumeDeclaration(input: TokenScanner = this.tokens): Node {
    const declaration: Record<string, Node[string]> = {};
    const value: Node[] = [];
    let error: Node | null = null;

    declaration.tokens = input.collect(() => {
      declaration.name = input.consume()!.value;

      let nextToken = input.peek();

      while (nextToken != null && nextToken.node === "whitespace") {
        input.consume();
        nextToken = input.peek();
      }

      if (!(nextToken != null && nextToken.node === "colon")) {
        error = this.createNode("error", { value: "invalid" });
        return;
      }

      input.consume();

      while (input.peek() != null) {
        value.push(this.consumeComponentValue(input)!);
      }
    });
    if (error !== null) return error;

    const importantTokens = value
      .filter((token) => {
        const node = token.node;
        return !(node === "whitespace" || node === "comment" || node === "semicolon");
      })
      .slice(-2);

    if (
      importantTokens.length === 2 &&
      importantTokens[0].node === "delim" &&
      importantTokens[0].value === "!" &&
      importantTokens[1].node === "ident" &&
      importantTokens[1].value.toLowerCase() === "important"
    ) {
      declaration.important = true;
      const exclIndex = value.indexOf(importantTokens[0]);

      value.splice(exclIndex, value.length - exclIndex);
    } else {
      declaration.important = false;
    }

    declaration.value = value;
    return this.createNode("declaration", declaration);
  }

  consumeDeclarations(
    input: TokenScanner = this.tokens,
    options: { strict?: boolean } = {},
  ): Node[] {
    const declarations: Node[] = [];

    let token: Node | null;
    while ((token = input.consume())) {
      switch (token.node) {
        case "comment":
        case "semicolon":
        case "whitespace":
          if (!rtest(options.strict)) declarations.push(token);
          break;

        case "at_keyword":
          input.reconsume();
          declarations.push(this.consumeAtRule(input));
          break;

        case "ident": {
          const declTokens: Node[] = [token];

          let nextToken: Node | null;
          while ((nextToken = input.peek())) {
            if (nextToken.node === "semicolon") break;
            declTokens.push(this.consumeComponentValue(input)!);
          }

          const decl = this.consumeDeclaration(new TokenScanner(declTokens));
          if (decl != null) declarations.push(decl);
          break;
        }

        default: {
          declarations.push(this.createNode("error", { value: "invalid" }));
          input.reconsume();

          let nextToken: Node | null;
          while ((nextToken = input.peek())) {
            if (nextToken.node === "semicolon") break;
            this.consumeComponentValue(input);
          }
        }
      }
    }

    return declarations;
  }

  /** @missingRailsName function — PERMANENT */
  consumeFunction(input: TokenScanner = this.tokens): Node {
    this._depth += 1;

    try {
      if (this._depth > this._maximumDepth) return this.discardBlock(input);

      const fn: Record<string, Node[string]> = {
        name: input.current!.value,
        value: [],
        tokens: [input.current],
      };

      fn.tokens = fn.tokens.concat(
        input.collect(() => {
          let token: Node | null;
          while ((token = input.consume())) {
            if (token.node === ")") break;
            if (token.node === "comment") continue;

            input.reconsume();
            fn.value.push(this.consumeComponentValue(input));
          }
        }),
      );

      return this.createNode("function", fn);
    } finally {
      this._depth -= 1;
    }
  }

  consumeQualifiedRule(input: TokenScanner = this.tokens): Node {
    const rule: Record<string, Node[string]> = { prelude: [] };
    let error: Node | null = null;

    rule.tokens = input.collect(() => {
      while (true) {
        const token = input.consume();
        if (token == null) {
          error = this.createNode("error", { value: "invalid" });
          return;
        }

        if (token.node === "{") {
          rule.block = this.consumeSimpleBlock(input).value;
          break;
        } else if (token.node === "simple_block" && token.start === "{") {
          rule.block = token.value;
          break;
        } else {
          input.reconsume();
          rule.prelude.push(this.consumeComponentValue(input));
        }
      }
    });
    if (error !== null) return error;

    return this.createNode("qualified_rule", rule);
  }

  consumeRules(flags: { topLevel?: boolean } = {}): Node[] {
    const rules: Node[] = [];

    let token: Node | null;
    while ((token = this.tokens.consume())) {
      switch (token.node) {
        case "comment":
        case "whitespace":
          rules.push(token);
          break;

        case "cdc":
        case "cdo":
          if (!flags.topLevel) {
            this.tokens.reconsume();
            const rule = this.consumeQualifiedRule();
            if (rule != null) rules.push(rule);
          }
          break;

        case "at_keyword": {
          this.tokens.reconsume();
          const rule = this.consumeAtRule();
          if (rule != null) rules.push(rule);
          break;
        }

        default: {
          this.tokens.reconsume();
          const rule = this.consumeQualifiedRule();
          if (rule != null) rules.push(rule);
        }
      }
    }

    return rules;
  }

  consumeSimpleBlock(input: TokenScanner = this.tokens): Node {
    this._depth += 1;

    try {
      if (this._depth > this._maximumDepth) return this.discardBlock(input);

      const startToken = input.current!.node;
      const endToken = Parser.BLOCK_END_TOKENS[startToken];

      const block: Record<string, Node[string]> = {
        start: startToken,
        end: endToken,
        value: [],
        tokens: [input.current],
      };

      block.tokens = block.tokens.concat(
        input.collect(() => {
          let token: Node | null;
          while ((token = input.consume())) {
            if (token.node === endToken) break;

            input.reconsume();
            block.value.push(this.consumeComponentValue(input));
          }
        }),
      );

      return this.createNode("simple_block", block);
    } finally {
      this._depth -= 1;
    }
  }

  discardBlock(input: TokenScanner): Node {
    const opening = input.current!;

    const stack = [opening.node === "function" ? ")" : Parser.BLOCK_END_TOKENS[opening.node]];
    let tokens = [opening];

    tokens = tokens.concat(
      input.collect(() => {
        while (stack.length > 0) {
          const token = input.consume();
          if (token == null) break;

          switch (token.node) {
            case "{":
            case "[":
            case "(":
              stack.push(Parser.BLOCK_END_TOKENS[token.node]);
              break;
            case "function":
              stack.push(")");
              break;
            case stack.at(-1):
              stack.pop();
          }
        }
      }),
    );

    return this.createNode("error", { value: "maximum-depth-exceeded", tokens });
  }

  createNode(type: string, properties: Record<string, Node[string]> = {}): Node {
    return Object.assign({ node: type }, properties);
  }

  createSelector(input: Node[]): Node {
    return this.createNode("selector", {
      value: this.parseValue(input),
      tokens: input,
    });
  }

  createStyleRule(rule: Node): Node {
    return this.createNode("style_rule", {
      selector: this.createSelector(rule.prelude),
      children: this.parseProperties(rule.block),
    });
  }

  parseComponentValue(input: TokenScanner | Node[] = this.tokens): Node {
    if (!(input instanceof TokenScanner)) input = new TokenScanner(input);

    while (input.peek() != null && input.peek()!.node === "whitespace") {
      input.consume();
    }

    if (input.peek() == null) {
      return this.createNode("error", { value: "empty" });
    }

    const value = this.consumeComponentValue(input)!;

    while (input.peek() != null && input.peek()!.node === "whitespace") {
      input.consume();
    }

    if (input.peek() == null) {
      return value;
    } else {
      return this.createNode("error", { value: "extra-input" });
    }
  }

  parseComponentValues(input: TokenScanner | Node[] = this.tokens): Node[] {
    if (!(input instanceof TokenScanner)) input = new TokenScanner(input);
    const tokens: Node[] = [];

    let token: Node | null;
    while ((token = this.consumeComponentValue(input))) {
      tokens.push(token);
    }

    return tokens;
  }

  parseDeclaration(input: TokenScanner | Node[] = this.tokens): Node {
    if (!(input instanceof TokenScanner)) input = new TokenScanner(input);

    while (input.peek() != null && input.peek()!.node === "whitespace") {
      input.consume();
    }

    if (input.peek() == null) {
      return this.createNode("error", { value: "empty" });
    } else if (input.peek()!.node !== "ident") {
      return this.createNode("error", { value: "invalid" });
    }

    const decl = this.consumeDeclaration(input);
    if (decl != null) {
      return decl;
    }

    return this.createNode("error", { value: "invalid" });
  }

  parseDeclarations(
    input: TokenScanner | Node[] = this.tokens,
    options: { strict?: boolean } = {},
  ): Node[] {
    if (!(input instanceof TokenScanner)) input = new TokenScanner(input);
    return this.consumeDeclarations(input, options);
  }

  parseProperties(input: TokenScanner | Node[] = this.tokens): Node[] {
    const properties: Node[] = [];

    for (const decl of this.parseDeclarations(input)) {
      if (decl.node !== "declaration") {
        properties.push(decl);
        continue;
      }

      const children: Node[] = [...decl.value];
      if (children.length > 0 && children.at(-1)!.node === "semicolon") children.pop();

      properties.push(
        this.createNode("property", {
          name: decl.name,
          value: this.parseValue(decl.value),
          children,
          important: decl.important,
          tokens: decl.tokens,
        }),
      );
    }

    return properties;
  }

  parseRule(input: TokenScanner | Node[] = this.tokens): Node {
    if (!(input instanceof TokenScanner)) input = new TokenScanner(input);
    let rule: Node;

    while (input.peek() != null && input.peek()!.node === "whitespace") {
      input.consume();
    }

    if (input.peek() == null) {
      return this.createNode("error", { value: "empty" });
    } else if (input.peek()!.node === "at_keyword") {
      rule = this.consumeAtRule(input);
    } else {
      rule = this.consumeQualifiedRule(input);
    }

    while (input.peek() != null && input.peek()!.node === "whitespace") {
      input.consume();
    }

    if (input.peek() == null) {
      return rule;
    } else {
      return this.createNode("error", { value: "extra-input" });
    }
  }

  parseValue(nodes: Node | Node[]): string {
    if (!Array.isArray(nodes)) nodes = [nodes];
    let string = "";

    for (const node of nodes) {
      switch (node.node) {
        case "comment":
        case "semicolon":
          continue;

        case "at_keyword":
        case "ident":
          string += node.value;
          break;

        case "function":
          if (typeof node.value === "string") {
            string += node.value;
            string += "(";
          } else {
            string += this.parseValue(node.tokens);
          }
          break;

        default:
          if ("raw" in node) {
            string += node.raw;
          } else if ("tokens" in node) {
            string += this.parseValue(node.tokens);
          }
      }
    }

    return string.replace(/^[\t\n\v\f\r \0]+|[\t\n\v\f\r \0]+$/g, "");
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Parser, null, "Crass::Parser"]]);
