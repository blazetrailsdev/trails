import type * as Yaml from "yaml";
import { IO } from "../io.js";
import { rbObjRespondTo } from "../object.js";
import { yaml as backend } from "../psych-adapter.js";
import { Handler } from "./handler.js";
import { SyntaxError } from "./syntax-error.js";

const yaml = backend as unknown as () => typeof Yaml;

const SCALAR_STYLES: Record<string, number> = {
  PLAIN: 1,
  QUOTE_SINGLE: 2,
  QUOTE_DOUBLE: 3,
  BLOCK_LITERAL: 4,
  BLOCK_FOLDED: 5,
};
const DEFAULT_TAG_DIRECTIVES: Record<string, string> = { "!": "!", "!!": "tag:yaml.org,2002:" };

interface QuotedScalarLexer {
  indentNext: number;
  parseQuotedScalar(): Generator<string, string | null>;
}

/**
 * `Psych::Parser` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/parser.rb:33`). The libyaml
 * event loop `psych_parser.c` runs is driven here off the backend's composed
 * documents.
 *
 * @noRailsEquivalent PERMANENT
 */
export class Parser {
  /** @noRailsEquivalent PERMANENT */
  static readonly ANY = 0;
  /** @noRailsEquivalent PERMANENT */
  static readonly UTF8 = 1;
  /** @noRailsEquivalent PERMANENT */
  static readonly UTF16LE = 2;
  /** @noRailsEquivalent PERMANENT */
  static readonly UTF16BE = 3;

  /** @noRailsEquivalent PERMANENT */
  handler: Handler;
  /** @noRailsEquivalent PERMANENT */
  externalEncoding: number;

  /** @noRailsEquivalent PERMANENT */
  constructor(handler: Handler = new Handler()) {
    this.handler = handler;
    this.externalEncoding = Parser.ANY;
  }

  /**
   * `Psych::Parser#parse` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/parser.rb:63-65`).
   *
   * @noRailsEquivalent PERMANENT
   */
  parse(
    yaml: string | Uint8Array | IO,
    path: string | null = rbObjRespondTo(yaml, "path")
      ? (yaml as unknown as { path: string }).path
      : "<unknown>",
  ): this {
    return this._nativeParse(this.handler, yaml, path);
  }

  /**
   * `parse` (`vendor/ruby/v3.3.11/ext/psych/psych_parser.c:244-520`). libyaml reads the
   * source's bytes (`yaml_parser_set_input_string`, `:271`), so a source held as
   * its bytes is decoded here. Malformed bytes or a malformed document raise `Psych::SyntaxError`
   * as `make_exception` does (`:80-100`), the former with the problem and byte
   * offset libyaml's reader reports (`yaml_parser_update_buffer`,
   * `vendor/libyaml/0.2.5/src/reader.c:142`).
   */
  private _nativeParse(
    handler: Handler,
    yamlSource: string | Uint8Array | IO,
    path: string | null,
  ): this {
    if (yamlSource instanceof IO) yamlSource = yamlSource.read();
    if (yamlSource instanceof Uint8Array) {
      try {
        yamlSource = new TextDecoder("utf-8", { fatal: true }).decode(yamlSource);
      } catch {
        const raw = yamlSource as Uint8Array;
        let offset = 0;
        for (;;) {
          const octet = raw[offset];
          const width =
            octet < 0x80
              ? 1
              : octet < 0xc0
                ? 0
                : octet < 0xe0
                  ? 2
                  : octet < 0xf0
                    ? 3
                    : octet < 0xf8
                      ? 4
                      : 0;
          if (width === 0)
            throw new SyntaxError(path, 1, 1, offset, "invalid leading UTF-8 octet", null);
          if (offset + width > raw.length)
            throw new SyntaxError(path, 1, 1, offset, "incomplete UTF-8 octet sequence", null);
          let value = width === 1 ? octet : octet & (0x7f >> width);
          for (let k = 1; k < width; k++) {
            if ((raw[offset + k] & 0xc0) !== 0x80)
              throw new SyntaxError(path, 1, 1, offset + k, "invalid trailing UTF-8 octet", null);
            value = (value << 6) | (raw[offset + k] & 0x3f);
          }
          if (value < [0, 0, 0x80, 0x800, 0x10000][width])
            throw new SyntaxError(path, 1, 1, offset, "invalid length of a UTF-8 sequence", null);
          if ((value >= 0xd800 && value <= 0xdfff) || value > 0x10ffff)
            throw new SyntaxError(path, 1, 1, offset, "invalid Unicode character", null);
          offset += width;
        }
      }
    }
    const lineCounter = new (yaml().LineCounter)();
    const parser = new (yaml().Parser)(lineCounter.addNewLine);
    const lexer = Reflect.get(parser, "lexer") as QuotedScalarLexer;
    const { parseQuotedScalar } = lexer;
    lexer.parseQuotedScalar = function* () {
      const { indentNext } = this;
      this.indentNext = 0;
      const next = yield* parseQuotedScalar.call(this);
      this.indentNext = indentNext;
      return next;
    };
    const docs = [...new (yaml().Composer)().compose(parser.parse(yamlSource))];
    const location = (start: number, end: number): void => {
      const s = lineCounter.linePos(start);
      const e = lineCounter.linePos(end);
      handler.eventLocation(s.line - 1, s.col - 1, e.line - 1, e.col - 1);
    };
    location(0, 0);
    handler.startStream(Parser.UTF8);
    for (const doc of docs) {
      const root = doc.contents;
      const end = root?.range?.[1] ?? 0;
      const closed =
        root != null && yaml().isCollection(root) && root.flow
          ? "}]".includes(yamlSource[end - 1] ?? "")
          : yaml().isScalar(root) && (root.type === "QUOTE_SINGLE" || root.type === "QUOTE_DOUBLE");
      const errors = closed ? doc.errors.filter((e) => e.pos[0] < end) : doc.errors;
      if (errors.length > 0) {
        const [error] = errors;
        const mark = lineCounter.linePos(error.pos[0]);
        throw new SyntaxError(path, mark.line, mark.col, error.pos[0], error.message, null);
      }
      const { directives } = doc;
      const version = directives.yaml.explicit
        ? directives.yaml.version.split(".").map(Number)
        : [];
      const tagDirectives = Object.entries(directives.tags).filter(
        ([handle, prefix]) => DEFAULT_TAG_DIRECTIVES[handle] !== prefix,
      );
      location(doc.range[0], doc.range[0]);
      handler.startDocument(version, tagDirectives, !directives.docStart);
      this.emitNode(handler, doc.contents, location);
      location(doc.range[2], doc.range[2]);
      handler.endDocument(!directives.docEnd);
    }
    location(yamlSource.length, yamlSource.length);
    handler.endStream();
    return this;
  }

  private emitNode(
    handler: Handler,
    node: unknown,
    location: (start: number, end: number) => void,
  ): void {
    const range = (node as { range?: [number, number, number] } | null)?.range;
    if (range) location(range[0], range[1]);
    if (yaml().isAlias(node)) {
      handler.alias(node.source);
    } else if (yaml().isScalar(node)) {
      const tag = node.tag ?? null;
      const style = SCALAR_STYLES[node.type ?? "PLAIN"];
      const value = String((node as { source?: unknown }).source ?? node.value ?? "");
      handler.scalar(
        value,
        node.anchor ?? null,
        tag,
        !tag && style === 1,
        !tag && style !== 1,
        style,
      );
    } else if (yaml().isSeq(node)) {
      handler.startSequence(node.anchor ?? null, node.tag ?? null, !node.tag, node.flow ? 2 : 1);
      for (const item of node.items) this.emitNode(handler, item, location);
      location(range![1], range![1]);
      handler.endSequence();
    } else if (yaml().isMap(node)) {
      handler.startMapping(node.anchor ?? null, node.tag ?? null, !node.tag, node.flow ? 2 : 1);
      for (const pair of node.items) this.emitPair(handler, pair, location);
      location(range![1], range![1]);
      handler.endMapping();
    } else if (yaml().isPair(node)) {
      handler.startMapping(null, null, true, 2);
      this.emitPair(handler, node, location);
      handler.endMapping();
    } else {
      handler.scalar("", null, null, true, false, 1);
    }
  }

  private emitPair(
    handler: Handler,
    pair: Yaml.Pair,
    location: (start: number, end: number) => void,
  ): void {
    this.emitNode(handler, pair.key, location);
    this.emitNode(handler, pair.value, location);
  }
}
