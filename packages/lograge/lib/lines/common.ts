import { extend, include } from "@blazetrails/ruby-compat/include";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export const Error = {
  name: "Lines::Error",

  tag<T extends object>(obj: T): T {
    extend(obj, Error);
    return obj;
  },
};

export class ParseError extends StandardError {
  static {
    include(this, Error);
  }
}

export const LIT_TRUE = "#t";
export const LIT_FALSE = "#f";
export const LIT_NIL = "nil";

export const SPACE = " ";
export const EQUAL = "=";
export const OPEN_BRACE = "{";
export const SHUT_BRACE = "}";
export const OPEN_BRACKET = "[";
export const SHUT_BRACKET = "]";
export const SINGLE_QUOTE = "'";
export const DOUBLE_QUOTE = '"';
export const DOT_DOT_DOT = "...";

export const BACKSLASH = "\\";
export const ESCAPED_SINGLE_QUOTE = "\\'";
export const ESCAPED_DOUBLE_QUOTE = '\\"';

export const NUM_MATCH = /-?(?:0|[1-9])\d*(?:\.\d+)?(?:[eE][+-]\d+)?/;
export const ISO8601_ZULU_CAPTURE = /^(\d\d\d\d)-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)Z$/m;
export const NUM_CAPTURE = new RegExp(`^(${NUM_MATCH.source})$`, "m");

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Error, null, "Lines::Error"],
  [() => ParseError, null, "Lines::ParseError"],
]);
