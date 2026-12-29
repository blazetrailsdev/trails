import { Crass, type Node } from "@blazetrails/crass";
import { rbAryReplace } from "@blazetrails/ruby-compat/array";
import { isInclude } from "@blazetrails/ruby-compat/enumerable";
import { rbObjDig } from "@blazetrails/ruby-compat/hash";
import { isPlainHash, rbProcCall, rtest } from "@blazetrails/ruby-compat/object";
import { Set } from "@blazetrails/ruby-compat/set";

import { Config } from "./config.js";
import { Sanitize } from "./sanitize.js";

type Kind = string | null;
type Tree = (Node | null)[];

export class CSS {
  static readonly IDENT_LIKE_FUSING_KINDS: Set<Kind> = new Set<Kind>([
    "bad_url",
    "cdc",
    "dimension",
    "function",
    "ident",
    "number",
    "percentage",
    "url",
    "-",
  ]).freeze();

  static readonly FUSING_TOKEN_KINDS: Readonly<Record<string, Set<Kind> | undefined>> =
    Object.freeze({
      at_keyword: CSS.IDENT_LIKE_FUSING_KINDS,
      dimension: CSS.IDENT_LIKE_FUSING_KINDS,
      hash: CSS.IDENT_LIKE_FUSING_KINDS,
      ident: CSS.IDENT_LIKE_FUSING_KINDS.union(["("]).freeze(),
      number: new Set<Kind>([
        "bad_url",
        "cdc",
        "dimension",
        "function",
        "ident",
        "number",
        "percentage",
        "url",
        "%",
      ]).freeze(),
      "#": CSS.IDENT_LIKE_FUSING_KINDS,
      "+": new Set<Kind>(["dimension", "number", "percentage"]).freeze(),
      "-": CSS.IDENT_LIKE_FUSING_KINDS,
      ".": new Set<Kind>(["dimension", "number", "percentage"]).freeze(),
      "/": new Set<Kind>(["*"]).freeze(),
      "@": new Set<Kind>(["bad_url", "cdc", "function", "ident", "url", "-"]).freeze(),
      hex_escape: CSS.IDENT_LIKE_FUSING_KINDS.union(["(", "whitespace"]).freeze(),
    });

  static readonly TRAILING_HEX_ESCAPE = /(?<!\\)(?:\\\\)*\\[0-9A-Fa-f]{1,6}$/;

  readonly config: {
    readonly allowComments: boolean;
    readonly allowHacks: boolean;
    readonly atRules: Iterable<string>;
    readonly atRulesWithProperties: Iterable<string>;
    readonly atRulesWithStyles: Iterable<string>;
    readonly importUrlValidator?: unknown;
    readonly properties: Iterable<string>;
    readonly protocols: Iterable<string>;
  };

  private readonly _atRules: Set<string>;
  private readonly _atRulesWithProperties: Set<string>;
  private readonly _atRulesWithStyles: Set<string>;
  private readonly _importUrlValidator: unknown;
  private readonly _parseOptions: {
    readonly preserveComments: boolean;
    readonly preserveHacks: boolean;
  };

  static properties(css: string, config: object = {}): string {
    return new this(config).properties(css);
  }

  static stylesheet(css: string | null, config: object = {}): string {
    return new this(config).stylesheet(css);
  }

  static treeBang(tree: Tree, config: object = {}): Tree {
    return new this(config).treeBang(tree);
  }

  constructor(config: object = {}) {
    const { css } = config as { css?: object | false | null };
    this.config = Config.merge(
      Config.DEFAULT.css,
      rtest(css) ? css : config,
    ) as unknown as CSS["config"];

    this._atRules = new Set(this.config.atRules);
    this._atRulesWithProperties = new Set(this.config.atRulesWithProperties);
    this._atRulesWithStyles = new Set(this.config.atRulesWithStyles);
    this._importUrlValidator = this.config.importUrlValidator;

    this._parseOptions = Object.freeze({
      preserveComments: this.config.allowComments,
      preserveHacks: this.config.allowHacks,
    });
  }

  properties(css: string): string {
    const tree = Crass.parseProperties(css, this._parseOptions);
    this.sanitizeTreeBang(tree, { declarations: true });
    this.separateTokensBang(tree);
    return Crass.Parser.stringify(tree);
  }

  stylesheet(css: string | null): string {
    const tree = Crass.parse(css, this._parseOptions);
    this.treeBang(tree);
    return Crass.Parser.stringify(tree);
  }

  treeBang(tree: Tree): Tree {
    this.sanitizeTreeBang(tree, { declarations: false });
    this.separateTokensBang(tree);
    return tree;
  }

  /** @internal */
  protected atRuleBang(rule: Node, { declarations }: { declarations: boolean }): Node | null {
    const name = rule.name.toLowerCase();

    if (this.isContainsInvalidNode(rule.prelude)) return null;

    if (this._atRulesWithStyles.has(name)) {
      let styles: Tree;
      if (declarations) {
        styles = Crass.Parser.parseProperties(rule.block, this._parseOptions);
      } else {
        styles = Crass.Parser.parseRules(rule.block, this._parseOptions);
      }

      rule.block = this.sanitizeTreeBang(styles, { declarations });
    } else if (this._atRulesWithProperties.has(name)) {
      const props = Crass.Parser.parseProperties(rule.block, this._parseOptions);
      rule.block = this.sanitizeTreeBang(props, { declarations: true });
    } else if (this._atRules.has(name)) {
      if (name === "import" && !rtest(this.isImportUrlAllowed(rule))) return null;
      if ("block" in rule) return null;
    } else {
      return null;
    }

    return rule;
  }

  /** @internal */
  protected isContainsInvalidNode(nodes: unknown): boolean {
    return this.isContainsNode(nodes, (node) => this.isInvalidNode(node));
  }

  /** @internal */
  protected isContainsNode(nodes: unknown, block: (node: Node) => boolean): boolean {
    if (!Array.isArray(nodes)) return false;

    const stack: unknown[] = [...nodes];

    while (stack.length > 0) {
      const node = stack.pop();
      if (!isPlainHash(node)) continue;
      if (block(node as Node)) return true;

      const value = node.value;
      if (Array.isArray(value)) for (const child of value) stack.push(child);
    }

    return false;
  }

  /** @internal */
  protected isImageFunction(name: string): boolean {
    return ["image", "image-set", "-webkit-image-set"].includes(name);
  }

  /** @internal */
  protected isImportUrlAllowed(rule: Node): unknown {
    if (!rtest(this._importUrlValidator)) return true;

    const urlToken = (rule.tokens as Node[]).find((t) => t.node === "url" || t.node === "string");

    let importUrl: string | null | undefined;
    if (!(urlToken && (importUrl = urlToken.value) != null)) return false;

    return rbProcCall(this._importUrlValidator, importUrl);
  }

  /** @internal */
  protected isInvalidNode(node: Node): boolean {
    return node.node === "bad_url" || node.node === "error";
  }

  /** @internal */
  protected propertyBang(prop: Node): Node | null {
    let name: string = prop.name.toLowerCase();

    if (rtest(this.config.allowHacks)) {
      if (/^[*_]/.test(name)) name = name.slice(1);
    }

    if (!isInclude(this.config.properties, name)) return null;

    const nodes: Node[] = [...prop.children];
    let combinedValue = "";

    for (const child of nodes) {
      if (this.isInvalidNode(child)) return null;

      const value = child.value;

      switch (child.node) {
        case "ident":
          if (typeof value === "string") combinedValue += value.toLowerCase();
          break;

        case "function":
          if ("name" in child) {
            name = child.name.toLowerCase() as string;

            if (this.isUrlFunction(name)) {
              if (!this.isValidUrl(child)) return null;
            }

            if (this.isImageFunction(name)) {
              if (!this.isValidImage(child)) return null;
            }

            combinedValue += name;
            if (name === "expression" || combinedValue === "expression") return null;
          }

          if (Array.isArray(value)) {
            for (const node of value) nodes.push(node);
          } else if (typeof value === "string") {
            const lowercaseValue = value.toLowerCase();
            combinedValue += lowercaseValue;
            if (lowercaseValue === "expression" || combinedValue === "expression") return null;
          }
          break;

        case "url":
          if (!this.isValidUrl(child)) return null;
          break;

        case "simple_block":
          if (child.start === "{") return null;

          if (Array.isArray(value)) for (const node of value) nodes.push(node);
          break;
      }
    }

    return prop;
  }

  /** @internal */
  protected sanitizeTreeBang(tree: Tree, { declarations }: { declarations: boolean }): Tree {
    let precededByProperty = false;

    rbAryReplace(
      tree,
      tree.map((node) => {
        if (node == null) return null;

        switch (node.node) {
          case "at_rule":
            precededByProperty = false;
            return this.atRuleBang(node, { declarations });

          case "comment":
            if (rtest(this.config.allowComments)) return node;
            break;

          case "property": {
            const prop = this.propertyBang(node);
            precededByProperty = prop !== null;
            return prop;
          }

          case "semicolon":
            if (precededByProperty) {
              precededByProperty = false;
              return node;
            }
            break;

          case "style_rule":
            precededByProperty = false;

            if (
              this.isContainsNode(
                rbObjDig(node, "selector", "tokens"),
                (token) => this.isInvalidNode(token) || token.node === "semicolon",
              )
            ) {
              return null;
            }

            this.sanitizeTreeBang(node.children, { declarations: true });
            return node;

          case "whitespace":
            return node;
        }

        return null;
      }),
    );

    return tree;
  }

  /** @internal */
  protected separateTokensBang(nodes: unknown, previous: Kind = null): Kind {
    if (!Array.isArray(nodes)) return previous;

    const separated: unknown[] = [];

    for (const node of nodes) {
      if (isPlainHash(node)) {
        switch (node.node) {
          case "at_rule":
            this.separateTokensBang(node.prelude, "at_keyword");
            if (node.block != null) this.separateTokensBang(node.block);
            previous = null;
            break;

          case "comment":
            previous = null;
            break;

          case "simple_block":
            if (CSS.FUSING_TOKEN_KINDS[previous!]?.has(node.start as string)) {
              separated.push({ node: "comment", raw: "/**/", value: "" });
            }

            this.separateTokensBang(node.value);
            previous = null;
            break;

          case "style_rule":
            this.separateTokensBang(rbObjDig(node, "selector", "tokens"), previous);
            this.separateTokensBang(node.children);
            previous = null;
            break;

          default:
            if ("raw" in node) {
              const [first, last] = this.tokenKinds(node as Node);

              if (CSS.FUSING_TOKEN_KINDS[previous!]?.has(first)) {
                separated.push({ node: "comment", raw: "/**/", value: "" });
              }

              previous = last;
            } else {
              previous = this.separateTokensBang(node.tokens, previous);
            }
        }
      }

      separated.push(node);
    }

    if (separated.length !== nodes.length) rbAryReplace(nodes, separated);
    return previous;
  }

  /** @internal */
  protected isSubstitutionFunction(name: string): boolean {
    return name.startsWith("--") || ["attr", "env", "if", "inherit", "var"].includes(name);
  }

  /** @internal */
  protected tokenKinds(token: Node): [Kind, Kind] {
    const type = token.node;
    let kinds: [Kind, Kind];

    switch (type) {
      case "at_keyword":
      case "hash":
        kinds = [null, type];
        break;

      case "bad_url":
      case "cdc":
      case "function":
      case "url":
        kinds = [type, null];
        break;

      case "dimension":
      case "ident":
      case "number":
        kinds = [type, type];
        break;

      case "percentage":
        kinds = [type, null];
        break;

      case "delim":
        kinds = [token.value, token.value];
        break;

      case "unicode_range":
        kinds = ["ident", "dimension"];
        break;

      case "column":
      case "dash_match":
      case "include_match":
      case "prefix_match":
      case "substring_match":
      case "suffix_match": {
        const raw = String(token.raw ?? "");
        kinds = [raw[0] ?? null, raw.at(-1) ?? null];
        break;
      }

      case "(":
        kinds = ["(", null];
        break;

      case "whitespace":
        kinds = ["whitespace", null];
        break;

      default:
        kinds = [null, null];
    }

    if (type !== "delim" && token.raw?.startsWith("*")) kinds[0] = "*";

    if (kinds[1] != null && CSS.TRAILING_HEX_ESCAPE.test(String(token.raw ?? ""))) {
      kinds[1] = "hex_escape";
    }

    return kinds;
  }

  /** @internal */
  protected isUrlFunction(name: string): boolean {
    return ["src", "url"].includes(name);
  }

  /** @internal */
  protected isUrlProtocolAllowed(url: string): boolean {
    const match = Sanitize.REGEX_PROTOCOL.exec(url);
    if (match) {
      return isInclude(this.config.protocols, match[1].toLowerCase());
    } else {
      return isInclude(this.config.protocols, ":relative");
    }
  }

  /** @internal */
  protected isValidUrl(node: Node): boolean {
    const type = node.node;
    let url: string;

    if (type === "function") {
      if (!("name" in node && this.isUrlFunction(node.name.toLowerCase()))) return false;
      if (!Array.isArray(node.value)) return false;

      let urlStringNode: Node | null = null;

      for (const token of node.value) {
        if (!isPlainHash(token)) return false;

        switch (token.node) {
          case "string":
            if (urlStringNode !== null) return false;
            urlStringNode = token as Node;
            break;

          case "whitespace":
            continue;

          default:
            return false;
        }
      }

      if (urlStringNode === null) return false;
      url = urlStringNode.value;
    } else if (type === "url") {
      url = node.value;
    } else {
      return false;
    }

    return this.isUrlProtocolAllowed(url);
  }

  /** @internal */
  protected isValidImage(node: Node): boolean {
    if (!(node.node === "function")) return false;
    if (!("name" in node && this.isImageFunction(node.name.toLowerCase()))) return false;
    if (!Array.isArray(node.value)) return false;

    const stack = node.value.map((token: unknown): [unknown, string | null] => [token, null]);

    while (stack.length > 0) {
      const [token, parentFunctionName] = stack.pop()!;
      if (!isPlainHash(token)) return false;

      let functionName: string | null = null;

      switch (token.node) {
        case "function":
          functionName = String(token.name ?? "").toLowerCase();
          if (this.isSubstitutionFunction(functionName)) return false;
          break;

        case "string":
          if (!(parentFunctionName === "type")) {
            if (!this.isUrlProtocolAllowed(token.value as string)) return false;
          }
          break;
      }

      const value = token.value;
      if (Array.isArray(value)) for (const child of value) stack.push([child, functionName]);
    }

    return true;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CSS, null, "Sanitize::CSS"]]);
