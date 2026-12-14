import { pack, toA } from "@blazetrails/ruby-compat/array";
import { cmp, equals as cmpEquals } from "@blazetrails/ruby-compat/comparable";
import { KERNEL_METHODS, PROTOCOL_PROBES } from "@blazetrails/ruby-compat/method-missing-proxy";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { OBJECT_METHOD_TABLE } from "@blazetrails/ruby-compat/object";
import {
  rbStrMatch,
  rbStrRespondTo,
  rbStrSend,
  STRING_METHOD_TABLE,
} from "@blazetrails/ruby-compat/string/method-table";
import { sliceBang } from "@blazetrails/ruby-compat/string/slice";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { String as JsonString } from "../core-ext/object/json.js";
import { deprecator } from "../deprecator.js";
import type { EncodeOptions } from "../json/encoding.js";
import { truncateBytes } from "../string-utils.js";
import { Unicode } from "./unicode.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- CLAUDE.md, "Generated attribute readers are properties"
export interface Chars {
  downcase(): Chars;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- CLAUDE.md, "Generated attribute readers are properties"
export class Chars {
  wrappedString: string;

  /** @missingRailsCall dup — PERMANENT */
  constructor(string: string, { deprecation = true }: { deprecation?: boolean } = {}) {
    if (deprecation) {
      deprecator().warn(
        "ActiveSupport::Multibyte::Chars is deprecated and will be removed in Rails 8.2. " +
          "Use normal string methods instead.",
      );
    }

    this.wrappedString = string;
  }

  toString(): string {
    return this.wrappedString;
  }

  toS(): string {
    return this.wrappedString;
  }

  toStr(): string {
    return this.wrappedString;
  }

  compareTo(other: unknown): number | null {
    return cmp(this.wrappedString, other);
  }

  equals = cmpEquals;

  matchOperator(pattern: unknown): unknown {
    return rbStrMatch(this.wrappedString, pattern);
  }

  isMatch(pattern: RegExp | string): boolean {
    return new RegExp(pattern).test(this.wrappedString);
  }

  actsLikeString(): boolean {
    return true;
  }

  methodMissing(method: string, ...args: unknown[]): unknown {
    let result: unknown;
    [result, this.wrappedString] = rbStrSend(this.wrappedString, method, ...args);
    if (method.endsWith("Bang")) {
      return result != null && result !== false ? this : null;
    } else {
      return typeof result === "string" ? this.chars(result) : result;
    }
  }

  respondToMissing(method: string, includePrivate: boolean): boolean {
    return rbStrRespondTo(this.wrappedString, method, includePrivate);
  }

  split(...args: [pattern?: string | RegExp | null, limit?: number]): Chars[] {
    return stringSplit(this.wrappedString, ...args).map(
      (i) => new (this.constructor as typeof Chars)(i),
    );
  }

  sliceBang(
    ...args: Parameters<typeof sliceBang> extends [string, ...infer A] ? A : never
  ): Chars | null {
    const [stringSliced, rest] = sliceBang(this.wrappedString, ...args);
    this.wrappedString = rest;
    if (stringSliced != null) {
      return this.chars(stringSliced);
    }
    return null;
  }

  /** @missingRailsArgs join — PERMANENT */
  reverse(): Chars {
    return this.chars(graphemeClusters(this.wrappedString).reverse().join(""));
  }

  limit(limit: number): Chars {
    return this.chars(truncateBytes(this.wrappedString, limit, { omission: null }));
  }

  titleize(): Chars {
    return this.chars(
      this.downcase()
        .toString()
        .replace(WORD_BOUNDARY_TITLEIZE, (_m, c: string) => c.toUpperCase()),
    );
  }

  titlecase(): Chars {
    return this.titleize();
  }

  decompose(): Chars {
    return this.chars(
      pack(Unicode.decompose(":canonical", toA(codepoints(this.wrappedString))), "U*"),
    );
  }

  compose(): Chars {
    return this.chars(pack(Unicode.compose(toA(codepoints(this.wrappedString))), "U*"));
  }

  graphemeLength(): number {
    return graphemeClusters(this.wrappedString).length;
  }

  tidyBytes(force: boolean = false): Chars {
    return this.chars(Unicode.tidyBytes(this.wrappedString, force));
  }

  asJson(options: EncodeOptions | null = null): unknown {
    return JsonString.asJson(this.toString(), options);
  }

  reverseBang(...args: []): this {
    this.wrappedString = this.reverse(...args).toString();
    return this;
  }

  tidyBytesBang(...args: [force?: boolean]): this {
    this.wrappedString = this.tidyBytes(...args).toString();
    return this;
  }

  /** @internal */
  private chars(string: string): Chars {
    return new (this.constructor as typeof Chars)(string);
  }
}

Object.setPrototypeOf(
  Chars.prototype,
  new Proxy(Object.create(Object.getPrototypeOf(Chars.prototype) as object) as object, {
    get(target, prop, receiver: Chars) {
      if (typeof prop === "symbol" || prop in target || receiver === Chars.prototype) {
        return Reflect.get(target, prop, receiver);
      }
      if (Object.hasOwn(OBJECT_METHOD_TABLE, prop)) {
        const method = OBJECT_METHOD_TABLE[prop] as (self: unknown, ...args: unknown[]) => unknown;
        return (...args: unknown[]) => method(receiver, ...args);
      }
      if (KERNEL_METHODS.has(prop) || !receiver.respondToMissing(prop, false)) {
        if (PROTOCOL_PROBES.has(prop) || KERNEL_METHODS.has(prop)) return undefined;
        return () => {
          throw new NoMethodError(`undefined method '${prop}' for an instance of Chars`);
        };
      }
      const member = (receiver.wrappedString as unknown as Record<string, unknown>)[prop];
      if (
        typeof member !== "function" &&
        (member !== undefined || !(prop in STRING_METHOD_TABLE))
      ) {
        return receiver.methodMissing(prop);
      }
      return (...args: unknown[]) => receiver.methodMissing(prop, ...args);
    },
    has(target, prop) {
      if (prop in target) return true;
      if (typeof prop !== "string" || KERNEL_METHODS.has(prop)) return false;
      return Object.hasOwn(OBJECT_METHOD_TABLE, prop);
    },
  }),
);

const W = "[\\p{L}\\p{M}\\p{N}\\p{Pc}]";
const WORD_BOUNDARY_TITLEIZE = new RegExp(`(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))('?\\S)`, "gu");

function graphemeClusters(string: string): string[] {
  return Array.from(new Intl.Segmenter().segment(string), (s) => s.segment);
}

function codepoints(string: string): number[] {
  return Array.from(string, (c) => c.codePointAt(0)!);
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Chars, null, "ActiveSupport::Multibyte::Chars"]]);
