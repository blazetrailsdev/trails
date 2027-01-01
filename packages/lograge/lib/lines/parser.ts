import { Time } from "@blazetrails/date";
import { Hash, hashAset } from "@blazetrails/ruby-compat/hash";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { StringScanner } from "@blazetrails/ruby-compat/string-scanner";
import {
  DOT_DOT_DOT,
  DOUBLE_QUOTE,
  EQUAL,
  ESCAPED_DOUBLE_QUOTE,
  ESCAPED_SINGLE_QUOTE,
  ISO8601_ZULU_CAPTURE,
  LIT_FALSE,
  LIT_NIL,
  LIT_TRUE,
  NUM_CAPTURE,
  OPEN_BRACE,
  OPEN_BRACKET,
  ParseError,
  SHUT_BRACE,
  SHUT_BRACKET,
  SINGLE_QUOTE,
  SPACE,
} from "./common.js";

/** @noRailsEquivalent PERMANENT */
export interface ParseOptions {
  symbolizeNames?: boolean;
}

export class Parser {
  static readonly DOT_DOT_DOT_MATCH = /\.\.\./;

  static readonly LITERAL_MATCH = /[^= \t\r\n\f\v}\]]+/;
  static readonly SINGLE_QUOTE_MATCH = /(?:\\.|[^'])*/;
  static readonly DOUBLE_QUOTE_MATCH = /(?:\\.|[^"])*/;

  private s: StringScanner;
  private opts: ParseOptions;

  static parse(string: string, opts: ParseOptions = {}): Record<string, unknown> {
    return new this(string, opts).parse();
  }

  constructor(string: string, opts: ParseOptions) {
    this.s = new StringScanner(string);
    this.opts = opts;
  }

  parse(): Record<string, unknown> {
    return this.innerObj();
  }

  protected accept(char: string): boolean {
    if (this.s.peek(1) === char) {
      this.s.pos += 1;
      return true;
    }
    return false;
  }

  protected skip(num: number): void {
    this.s.pos += num;
  }

  protected expect(char: string): void {
    if (!this.accept(char)) {
      this.fail(`Expected '${char}' but got '${this.s.peek(1)}'`);
    }
  }

  protected fail(msg: string): never {
    throw new ParseError(`At ${rbObjAsString(this.s)}, ${msg}`);
  }

  protected dbg(..._x: unknown[]): void {}

  protected innerObj(): Record<string, unknown> {
    this.dbg("inner_obj");
    const obj = (this.opts.symbolizeNames ? new Hash() : {}) as Record<string, unknown>;
    if (this.s.scan(Parser.DOT_DOT_DOT_MATCH) !== null) {
      hashAset(obj, DOT_DOT_DOT, "");
      return obj;
    }

    if (this.s.isEos() || this.s.peek(1) === SHUT_BRACE) return obj;

    let k = this.key();
    this.expect(EQUAL);
    hashAset(obj, k, this.value());

    while (this.accept(SPACE) && !this.s.isEos()) {
      k = this.key();
      this.expect(EQUAL);
      hashAset(obj, k, this.value());
    }

    return obj;
  }

  protected key(): string | symbol {
    this.dbg("key");

    let ret: string;
    switch (this.s.peek(1)) {
      case SINGLE_QUOTE:
        ret = this.singleQuotedString();
        break;
      case DOUBLE_QUOTE:
        ret = this.doubleQuotedString();
        break;
      default:
        ret = this.literal(false) as string;
    }
    return this.opts.symbolizeNames ? Symbol.for(ret) : ret;
  }

  protected singleQuotedString(): string {
    this.dbg("single_quoted_string");

    this.expect(SINGLE_QUOTE);
    const str = this.s
      .scan(Parser.SINGLE_QUOTE_MATCH)!
      .replaceAll(ESCAPED_SINGLE_QUOTE, SINGLE_QUOTE);
    this.expect(SINGLE_QUOTE);
    return str;
  }

  protected doubleQuotedString(): string {
    this.dbg("double_quoted_string");

    this.expect(DOUBLE_QUOTE);
    const str = this.s
      .scan(Parser.DOUBLE_QUOTE_MATCH)!
      .replaceAll(ESCAPED_DOUBLE_QUOTE, DOUBLE_QUOTE);
    this.expect(DOUBLE_QUOTE);
    return str;
  }

  protected literal(subParse: boolean | "sub_parse"): unknown {
    this.dbg("literal", subParse);

    const literal = this.s.scan(Parser.LITERAL_MATCH);

    if (literal === null) return "";

    if (!subParse) return literal;

    if (literal === LIT_NIL) {
      return null;
    } else if (literal === LIT_TRUE) {
      return true;
    } else if (literal === LIT_FALSE) {
      return false;
    }
    const match = ISO8601_ZULU_CAPTURE.exec(literal);
    if (match) {
      const [year, month, day, hour, min, sec] = match.slice(1).map((s) => Number(toI(s)));
      return Time.new(year, month, day, hour, min, sec, "+00:00").utc();
    } else if (NUM_CAPTURE.test(literal)) {
      return literal.includes(".") ? kernelFloat(literal) : kernelInteger(literal);
    } else {
      return literal;
    }
  }

  protected value(): unknown {
    this.dbg("value");

    switch (this.s.peek(1)) {
      case OPEN_BRACKET:
        return this.list();
      case OPEN_BRACE:
        return this.object();
      case DOUBLE_QUOTE:
        return this.doubleQuotedString();
      case SINGLE_QUOTE:
        return this.singleQuotedString();
      default:
        return this.literal("sub_parse");
    }
  }

  protected list(): unknown[] {
    this.dbg("list");

    const list: unknown[] = [];
    this.expect(OPEN_BRACKET);
    list.push(this.value());
    while (this.accept(SPACE)) {
      list.push(this.value());
    }
    this.expect(SHUT_BRACKET);
    return list;
  }

  protected object(): Record<string, unknown> {
    this.dbg("object");

    this.expect(OPEN_BRACE);
    const obj = this.innerObj();
    this.expect(SHUT_BRACE);
    return obj;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Parser, null, "Lines::Parser"]]);
