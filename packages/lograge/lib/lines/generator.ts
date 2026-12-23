import { Time } from "@blazetrails/date";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import {
  isPlainHash,
  rbInspect,
  rbObjAsString,
  rbObjSingletonClass,
} from "@blazetrails/ruby-compat/object";
import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";
import {
  DOT_DOT_DOT,
  DOUBLE_QUOTE,
  ESCAPED_DOUBLE_QUOTE,
  LIT_FALSE,
  LIT_NIL,
  LIT_TRUE,
  NUM_CAPTURE,
  OPEN_BRACE,
  OPEN_BRACKET,
  SHUT_BRACE,
  SHUT_BRACKET,
  SINGLE_QUOTE,
  SPACE,
} from "./common.js";

/** @noRailsEquivalent PERMANENT */
export interface GenerateOptions {
  maxNesting?: number;
  maxBytesize?: number;
}

const SINGLE_QUOTE_MATCH = /'/;
const STRING_ESCAPE_MATCH = /[ \t\r\n\f\v"=:{}[\]]/;

export const Generator = {
  name: "Lines::Generator",
  SINGLE_QUOTE_MATCH,
  STRING_ESCAPE_MATCH,

  generate(
    obj: Record<string, unknown> | Map<unknown, unknown>,
    opts: GenerateOptions = {},
  ): string {
    const maxNesting = opts.maxNesting ?? 4;
    const maxBytesize = opts.maxBytesize ?? 4096;

    const depth = maxNesting - 1;
    let bytesize = 0;

    const line: string[] = [];
    for (const [k, v] of obj instanceof Map ? obj : Object.entries(obj)) {
      if (bytesize + (line.length - 1) > maxBytesize) {
        break;
      }
      const str = `${Generator.keyenc(k)}=${Generator.valenc(v, depth)}`;
      bytesize += rbStrBytesize(str);
      line.push(str);
    }
    if (bytesize + (line.length - 1) > maxBytesize) {
      if (bytesize + (line.length - 1) - (rbStrBytesize(line[line.length - 1]) - 3) > maxBytesize) {
        line.pop();
      }
      line[line.length - 1] = DOT_DOT_DOT;
    }
    return line.join(SPACE);
  },

  /** @internal */
  valenc(x: unknown, depth: number): string {
    if (isPlainHash(x) || x instanceof Map) return Generator.objenc(x, depth);
    if (Array.isArray(x)) return Generator.arrenc(x, depth);
    if (typeof x === "string") return Generator.strenc(x);
    if (typeof x === "number" || typeof x === "bigint" || x instanceof Number) {
      return Generator.numenc(x);
    }
    if (x instanceof Time) return Generator.timeenc(x);
    if (x === true) return LIT_TRUE;
    if (x === false) return LIT_FALSE;
    if (x == null) return LIT_NIL;
    return Generator.litenc(x);
  },

  /** @internal */
  objencInternal(x: Record<string, unknown> | Map<unknown, unknown>, depth: number): string {
    depth -= 1;
    if (depth < 0) {
      return DOT_DOT_DOT;
    } else {
      return [...(x instanceof Map ? x : Object.entries(x))]
        .map(([k, v]) => `${Generator.keyenc(k)}=${Generator.valenc(v, depth)}`)
        .join(SPACE);
    }
  },

  /** @internal */
  objenc(x: Record<string, unknown> | Map<unknown, unknown>, depth: number): string {
    return OPEN_BRACE + Generator.objencInternal(x, depth) + SHUT_BRACE;
  },

  /** @internal */
  arrencInternal(a: unknown[], depth: number): string {
    depth -= 1;
    if (depth < 0) {
      return DOT_DOT_DOT;
    } else {
      return a.map((x) => Generator.valenc(x, depth)).join(SPACE);
    }
  },

  /** @internal */
  arrenc(a: unknown[], depth: number): string {
    return OPEN_BRACKET + Generator.arrencInternal(a, depth) + SHUT_BRACKET;
  },

  /** @internal */
  keyenc(s: unknown): string {
    const string = rbObjAsString(s);
    if (SINGLE_QUOTE_MATCH.test(string)) {
      return rbInspect(string);
    } else if (STRING_ESCAPE_MATCH.test(string)) {
      return (
        SINGLE_QUOTE +
        rbInspect(string).slice(1, -1).replaceAll(ESCAPED_DOUBLE_QUOTE, DOUBLE_QUOTE) +
        SINGLE_QUOTE
      );
    } else {
      return string;
    }
  },

  /** @internal */
  strenc(s: unknown): string {
    const string = rbObjAsString(s);
    if (SINGLE_QUOTE_MATCH.test(string)) {
      return rbInspect(string);
    } else if (
      STRING_ESCAPE_MATCH.test(string) ||
      NUM_CAPTURE.test(string) ||
      string === LIT_TRUE ||
      string === LIT_FALSE ||
      string === LIT_NIL ||
      string === DOT_DOT_DOT
    ) {
      return (
        SINGLE_QUOTE +
        rbInspect(string).slice(1, -1).replaceAll(ESCAPED_DOUBLE_QUOTE, DOUBLE_QUOTE) +
        SINGLE_QUOTE
      );
    } else {
      return string;
    }
  },

  /** @internal */
  numenc(n: unknown): string {
    return rbObjAsString(n);
  },

  /** @internal */
  litenc(x: unknown): string {
    try {
      return Generator.strenc(rbInspect(x));
    } catch {
      return Generator.strenc(rbInspect(rbModAncestors(rbObjSingletonClass(x as object))[0]));
    }
  },

  /** @internal */
  timeenc(t: Time): string {
    return t.utc().xmlschema();
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Generator, null, "Lines::Generator"]]);
