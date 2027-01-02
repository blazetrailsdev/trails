/* eslint-disable @typescript-eslint/no-namespace -- Ruby's `JSON` module is a
   namespace of module functions; ESM syntax cannot spell `JSON.dump`. */
import { classpaths } from "./classpath.js";
import { ArgumentError } from "./argument-error.js";
import { Hash, generatorState } from "./hash.js";
import { rbCString, rbObjClass, rbObjClassname, toS } from "./object.js";
import { rbCheckStringType } from "./string/support.js";
import { StandardError } from "./standard-error.js";
import { TypeError } from "./type-error.js";

const globalJSON = globalThis.JSON;

/**
 * Ruby's stdlib `JSON` module, the two entry points Rails hands to a
 * `serializer:` kwarg — `ActiveRecord::SignedId#signed_id_verifier` passes the
 * constant bare (`signed_id.rb:79`), and the module has to be nameable as
 * `JSON` at that call site for the port to read like the Ruby.
 *
 * This is stdlib, not Rails — `ActiveSupport::JSON` (`json.ts` in
 * `@blazetrails/activesupport`) is a different module with `encode`/`decode`,
 * and its `dump` carries ActiveSupport's HTML-escaping encoder rather than the
 * json gem's plain `generate`.
 *
 * `dump` generates under `dump_default_options`
 * (`vendor/ruby/v3.3.11/ext/json/lib/json/common.rb:582-586`): no `max_nesting`, and
 * `NaN` allowed.
 *
 * @noRailsEquivalent PERMANENT — Ruby stdlib, not Rails: `JSON.dump`
 * (`vendor/ruby/v3.3.11/ext/json/lib/json/common.rb:541`) and `JSON.load` (`:615`) ship
 * with the interpreter, so no Rails file defines them.
 */
export namespace JSON {
  /** @noRailsEquivalent PERMANENT */
  export function deepConstGet(path: string): unknown {
    let constant: unknown = globalThis;
    for (const name of path.split("::").filter((segment, i) => i > 0 || segment !== "")) {
      if (
        constant === null ||
        (typeof constant !== "object" && typeof constant !== "function") ||
        !(name in constant)
      ) {
        throw new ArgumentError(`can't get const ${path}: uninitialized constant ${name}`);
      }
      constant = (constant as Record<string, unknown>)[name];
    }
    return constant;
  }

  /** The default state's `max_nesting` (`vendor/ruby/v3.3.11/ext/json/generator/generator.c:711`). */
  const defaultMaxNesting: number = 100;

  /**
   * `JSON.parse` (`vendor/ruby/v3.3.11/ext/json/lib/json/common.rb:219`). The parser
   * takes the source through `StringValue` and `convert_encoding`
   * (`vendor/ruby/v3.3.11/ext/json/parser/parser.rl:673-687,805`), which reads an
   * `ASCII-8BIT` source as UTF-8, so a source held as its bytes is decoded here.
   * A malformed source raises `JSON::ParserError`. With an
   * options hash an object is parsed into a `Hash`, its names Symbols under
   * `symbolizeNames` and every value frozen under `freeze` (`parser.rl:742-752`),
   * or into a new `objectClass` instance filled through its `[]=`
   * (`parser.rl:139-143,179`). Between tokens the source is read through the
   * grammar's `ignore = ws | comment` (`parser.rl:100-108`): a block comment,
   * and a `//` comment running to and including its newline, each read as
   * whitespace; a comment left open raises `ParserError`. An Array or Object
   * opened past `max_nesting` raises `NestingError` (`parser.rl:175,439`).
   *
   * V8's parser stands in for `parser.rl`, so its `SyntaxError` is raised as
   * the `ParserError` `parser.rl` raises.
   *
   * @inventedArm catch — PERMANENT
   * @noRailsEquivalent PERMANENT — Ruby stdlib `JSON.parse`
   * (`vendor/ruby/v3.3.11/ext/json/lib/json/common.rb:219`).
   */
  export function parse(
    source: string | Uint8Array,
    opts?: {
      symbolizeNames?: boolean;
      freeze?: boolean;
      objectClass?: new () => Hash<string, unknown>;
      quirksMode?: boolean;
      allowComments?: boolean;
    },
  ): unknown {
    if (source instanceof Uint8Array) {
      try {
        source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(source);
      } catch {
        throw new ParserError("source sequence is illegal/malformed utf-8");
      }
    }
    if (typeof source !== "string") {
      throw new TypeError(`no implicit conversion of ${rbObjClassname(source)} into String`);
    }
    let reviving = false;
    let currentNesting = 0;
    let out = "";
    let start = 0;
    let index = 0;
    let digits = 0;
    /** @perf 6x — PERMANENT */
    let bignum = false;
    while (index < source.length) {
      const char = source[index];
      if (char >= "0" && char <= "9") {
        if (++digits === 16) bignum = true;
        index++;
        continue;
      }
      digits = 0;
      if (char === '"') {
        for (;;) {
          index = source.indexOf('"', index + 1);
          if (index === -1) index = source.length;
          /** @perf 3x — PERMANENT */
          let escape = index;
          while (source[escape - 1] === "\\") escape--;
          if ((index - escape) % 2 === 0 || index === source.length) break;
        }
        index++;
      } else if (char === "/" && source[index + 1] === "*") {
        const end = source.indexOf("*/", index + 2);
        if (end === -1) throw new ParserError(`unexpected token at '${source.slice(index)}'`);
        out += source.slice(start, index) + " ";
        index = start = end + 2;
      } else if (char === "/" && source[index + 1] === "/") {
        const end = source.indexOf("\n", index + 2);
        if (end === -1) throw new ParserError(`unexpected token at '${source.slice(index)}'`);
        out += source.slice(start, index) + " ";
        index = start = end + 1;
      } else {
        if (char === "[" || char === "{") {
          currentNesting++;
          if (defaultMaxNesting && currentNesting > defaultMaxNesting) {
            throw new NestingError(`nesting of ${currentNesting} is too deep`);
          }
        } else if (char === "]" || char === "}") {
          currentNesting--;
        }
        index++;
      }
    }
    const reviver =
      opts?.symbolizeNames == null && opts?.freeze == null && opts?.objectClass == null
        ? bignum
          ? (_key: string, value: unknown, context?: { source?: string }): unknown =>
              jsonDecodeInum(value, context)
          : undefined
        : (_key: string, value: unknown, context?: { source?: string }): unknown => {
            reviving = true;
            value = jsonDecodeInum(value, context);
            if (Array.isArray(value)) return opts.freeze ? Object.freeze(value) : value;
            if (typeof value !== "object" || value === null) return value;
            const hash = opts.objectClass ? new opts.objectClass() : new Hash<string, unknown>();
            for (const [name, v] of Object.entries(value)) {
              hash.set((opts.symbolizeNames ? Symbol.for(name) : name) as string, v);
            }
            return opts.freeze ? hash.freeze() : hash;
          };
    try {
      return globalJSON.parse(start === 0 ? source : out + source.slice(start), reviver);
    } catch (error) {
      if (error instanceof SyntaxError && !reviving) throw new ParserError(error.message);
      throw error;
    }
  }

  /** vendor/json/v3.0.1/ext/json/ext/parser/parser.c:1115 */
  function jsonDecodeInum(value: unknown, context?: { source?: string }): unknown {
    if (
      typeof value === "number" &&
      !Number.isSafeInteger(value) &&
      context?.source !== undefined &&
      /^-?\d+$/.test(context.source)
    ) {
      return BigInt(context.source);
    }
    return value;
  }

  /**
   * `JSON.pretty_generate` (`vendor/ruby/v3.3.11/ext/json/lib/json/common.rb:374`) over
   * `generate_json_object` / `generate_json_array` and `json_object_i`
   * (`vendor/ruby/v3.3.11/ext/json/generator/generator.c:837-950`), with the pretty
   * state's defaults (`common.rb:352-355`), whose `max_nesting` is 100
   * (`generator.c:711`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export function prettyGenerate(
    obj: unknown,
    {
      indent = "  ",
      space = " ",
      objectNl = "\n",
      arrayNl = "\n",
    }: { indent?: string; space?: string; objectNl?: string; arrayNl?: string } = {},
  ): string {
    const generate = (value: unknown, depth: number): string => {
      if (Array.isArray(value)) {
        depth += 1;
        if (defaultMaxNesting !== 0 && depth > defaultMaxNesting) {
          throw new NestingError(`nesting of ${depth - 1} is too deep`);
        }
        let buffer = "[" + arrayNl;
        value.forEach((element, i) => {
          if (i > 0) buffer += "," + arrayNl;
          buffer += indent.repeat(depth) + generate(element, depth);
        });
        return buffer + arrayNl + indent.repeat(depth - 1) + "]";
      }
      if (value instanceof Hash) value = value.toJSON(new State(depth));
      if (
        value instanceof Hash ||
        (value !== null &&
          typeof value === "object" &&
          [Object.prototype, null].includes(Object.getPrototypeOf(value)))
      ) {
        depth += 1;
        if (defaultMaxNesting !== 0 && depth > defaultMaxNesting) {
          throw new NestingError(`nesting of ${depth - 1} is too deep`);
        }
        let buffer = "{";
        const pairs = value instanceof Hash ? hashPairs(value) : Object.entries(value);
        pairs.forEach(([key, val], i) => {
          if (i > 0) buffer += ",";
          buffer += objectNl + indent.repeat(depth);
          buffer += rawGenerateJsonString(key) + ":" + space + generate(val, depth);
        });
        return buffer + objectNl + indent.repeat(depth - 1) + "}";
      }
      return generateJson(value, depth);
    };
    return generate(obj, 0);
  }

  /**
   * `JSON.generate` (`vendor/ruby/v3.3.11/ext/json/lib/json/common.rb:300-307`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export function generate(obj: unknown): string {
    return generateJson(obj, 0);
  }

  /**
   * vendor/json/v3.0.1/ext/json/ext/generator/generator.c:1980
   *
   * @noRailsEquivalent PERMANENT
   */
  export class State {
    /** @noRailsEquivalent PERMANENT */
    readonly [generatorState] = true;

    /** @noRailsEquivalent PERMANENT */
    depth: number;

    /** @noRailsEquivalent PERMANENT */
    constructor(depth: number = 0) {
      this.depth = depth;
    }
  }

  /**
   * vendor/json/v3.0.1/lib/json/common.rb:232
   *
   * @noRailsEquivalent PERMANENT
   */
  export class Fragment {
    /** @noRailsEquivalent PERMANENT */
    readonly json: string;

    /** @noRailsEquivalent PERMANENT */
    constructor(json: unknown) {
      const string = rbCheckStringType(json);
      if (string == null) {
        throw new TypeError(` no implicit conversion of ${rbObjClassname(json)} into String`);
      }
      this.json = string;
    }

    /** @noRailsEquivalent PERMANENT */
    toJson(_state: unknown = null): string {
      return this.json;
    }
  }

  /**
   * vendor/json/v3.0.1/lib/json/common.rb:792
   *
   * @noRailsEquivalent PERMANENT
   */
  export class Coder {
    /** @noRailsEquivalent PERMANENT */
    readonly asJson: ((value: unknown, isKey: boolean) => unknown) | null;

    /** @noRailsEquivalent PERMANENT */
    constructor(asJson: ((value: unknown, isKey: boolean) => unknown) | null = null) {
      this.asJson = asJson;
    }

    /** @noRailsEquivalent PERMANENT */
    dump(object: unknown): string {
      return generateJsonStrict(object, this.asJson, 0);
    }
  }

  /**
   * `JSON::JSONError` (`vendor/ruby/v3.3.11/ext/json/lib/json/common.rb:141`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export class JSONError extends StandardError {}

  /**
   * `JSON::GeneratorError` (`vendor/ruby/v3.3.11/ext/json/lib/json/common.rb:161`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export class GeneratorError extends JSONError {}

  /**
   * `JSON::ParserError` (`vendor/ruby/v3.3.11/ext/json/lib/json/common.rb:150`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export class ParserError extends JSONError {}

  /**
   * `JSON::NestingError` (`vendor/ruby/v3.3.11/ext/json/lib/json/common.rb:154`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export class NestingError extends ParserError {}

  /** `json_object_i` (`vendor/ruby/v3.3.11/ext/json/generator/generator.c:837`) names each key. */
  function hashPairs(hash: Hash<unknown, unknown> | Map<unknown, unknown>): [string, unknown][] {
    return Array.from(hash, ([key, value]) => [
      typeof key === "symbol" ? key.description! : String(key ?? ""),
      value,
    ]);
  }

  /**
   * `generate_json` (`vendor/ruby/v3.3.11/ext/json/generator/generator.c:1029-1063`)
   * under the default state: a Float is its `to_s`, and raises unless finite
   * (`generate_json_float`, `:1014-1027`); a Bignum is its `to_s`
   * (`generate_json_bignum`); anything else answers its `to_json` (JS's
   * `toJSON`), else is written as the String of its `to_s` (`:1054-1062`). An
   * Object or Array past the state's `max_nesting` of 100 (`:711`) raises
   * `NestingError` (`generate_json_object` / `generate_json_array`, `:889-896`,
   * `:924-930`).
   */
  function generateJson(
    obj: unknown,
    depth: number,
    maxNesting: number = defaultMaxNesting,
    allowNan: boolean = false,
  ): string {
    if (typeof obj === "string") return rawGenerateJsonString(obj);
    if (obj instanceof Uint8Array) return generateJsonBytes(obj);
    if (obj instanceof Hash) obj = obj.toJSON(new State(depth));
    if (obj instanceof Hash || obj instanceof Map) {
      depth += 1;
      if (maxNesting !== 0 && depth > maxNesting) {
        throw new NestingError(`nesting of ${depth - 1} is too deep`);
      }
      const pairs = hashPairs(obj).map(
        ([key, value]) =>
          rawGenerateJsonString(key) + ":" + generateJson(value, depth, maxNesting, allowNan),
      );
      return "{" + pairs.join(",") + "}";
    }
    const proto: unknown =
      obj !== null && typeof obj === "object" ? Object.getPrototypeOf(obj) : undefined;
    if (proto === Object.prototype || proto === null) {
      depth += 1;
      if (maxNesting !== 0 && depth > maxNesting) {
        throw new NestingError(`nesting of ${depth - 1} is too deep`);
      }
      const record = obj as Record<string, unknown>;
      let json = "{";
      let first = true;
      for (const key in record) {
        if (!Object.hasOwn(record, key)) continue;
        if (first) first = false;
        else json += ",";
        json +=
          rawGenerateJsonString(key) + ":" + generateJson(record[key], depth, maxNesting, allowNan);
      }
      return json + "}";
    }
    if (Array.isArray(obj)) {
      depth += 1;
      if (maxNesting !== 0 && depth > maxNesting) {
        throw new NestingError(`nesting of ${depth - 1} is too deep`);
      }
      let json = "[";
      for (let i = 0; i < obj.length; i++) {
        if (i > 0) json += ",";
        json += generateJson(obj[i], depth, maxNesting, allowNan);
      }
      return json + "]";
    }
    if (obj instanceof Fragment) return obj.toJson();
    if (obj == null) return "null";
    if (typeof obj === "boolean") return String(obj);
    if (typeof obj === "number" && Number.isSafeInteger(obj) && !Object.is(obj, -0)) {
      return String(obj);
    }
    if (typeof obj === "bigint") return String(obj);
    if (typeof obj === "number" || obj instanceof Number) {
      const value = obj.valueOf();
      if (!Number.isFinite(value)) {
        if (!allowNan) throw new GeneratorError(`${toS(obj)} not allowed in JSON`);
        return toS(obj);
      }
      return fpconvDtoa(value);
    }
    if (typeof (obj as { toJSON?: unknown }).toJSON === "function") {
      return generateJson(
        (obj as { toJSON(state: State): unknown }).toJSON(new State(depth)),
        depth,
        maxNesting,
        allowNan,
      );
    }
    const str: string | Uint8Array = toS(obj);
    return typeof str === "string" ? globalJSON.stringify(str) : generateJsonBytes(str);
  }

  /** `generate_json_string` (`vendor/ruby/v3.3.11/ext/json/generator/generator.c:963`). */
  function generateJsonBytes(obj: Uint8Array): string {
    try {
      return globalJSON.stringify(new TextDecoder("utf-8", { fatal: true }).decode(obj));
    } catch {
      throw new GeneratorError("source sequence is illegal/malformed utf-8");
    }
  }

  /** vendor/json/v3.0.1/ext/json/ext/vendor/fpconv.c:291 */
  function emitDigits(digits: string, ndigits: number, K: number): string {
    const exp = Math.abs(K + ndigits - 1);
    if (K >= 0 && exp < 15) return `${digits}${"0".repeat(K)}.0`;
    if (K < 0 && (K > -7 || exp < 10)) {
      const offset = ndigits + K;
      if (offset <= 0) return `0.${"0".repeat(-offset)}${digits}`;
      return `${digits.slice(0, offset)}.${digits.slice(offset)}`;
    }
    const fraction = ndigits > 1 ? `.${digits.slice(1)}` : "";
    return `${digits[0]}${fraction}e${K + ndigits - 1 < 0 ? "-" : "+"}${exp}`;
  }

  /** vendor/json/v3.0.1/ext/json/ext/vendor/fpconv.c:431 */
  function fpconvDtoa(d: number): string {
    const sign = d < 0 || Object.is(d, -0) ? "-" : "";
    if (d === 0) return `${sign}0.0`;
    const [significand, exponent] = Math.abs(d).toExponential().split("e");
    const digits = significand.replace(".", "");
    return sign + emitDigits(digits, digits.length, Number(exponent) - digits.length + 1);
  }

  /** vendor/json/v3.0.1/ext/json/ext/generator/generator.c:1037 */
  function increaseDepth(depth: number): number {
    depth += 1;
    if (defaultMaxNesting !== 0 && depth > defaultMaxNesting) {
      throw new NestingError(
        `nesting of ${depth - 1} is too deep. Did you try to serialize objects with circular references?`,
      );
    }
    return depth;
  }

  /**
   * vendor/json/v3.0.1/ext/json/ext/generator/generator.c:1196
   *
   * @perf 3x — PERMANENT
   */
  function generateJsonStrict(
    obj: unknown,
    asJson: ((value: unknown, isKey: boolean) => unknown) | null,
    depth: number,
  ): string {
    let asJsonCalled = false;
    for (;;) {
      if (obj == null) return "null";
      if (typeof obj === "boolean") return String(obj);
      if (typeof obj === "string") return rawGenerateJsonString(obj);
      if (typeof obj === "bigint") return String(obj);
      const proto: unknown = typeof obj === "object" ? Object.getPrototypeOf(obj) : undefined;
      if (proto === Array.prototype) {
        depth = increaseDepth(depth);
        const array = obj as unknown[];
        let json = "[";
        for (let i = 0; i < array.length; i++) {
          if (i > 0) json += ",";
          json += generateJsonStrict(array[i], asJson, depth);
        }
        return json + "]";
      }
      if (proto === Object.prototype) {
        depth = increaseDepth(depth);
        const record = obj as Record<string, unknown>;
        let json = "{";
        let first = true;
        for (const key in record) {
          if (!Object.hasOwn(record, key)) continue;
          if (first) first = false;
          else json += ",";
          json += rawGenerateJsonString(key) + ":" + generateJsonStrict(record[key], asJson, depth);
        }
        return json + "}";
      }
      if (proto !== undefined && rbObjClass(obj) === rbCString) {
        if (!(obj instanceof Uint8Array)) return globalJSON.stringify(String(obj));
        return generateJsonBytes(obj);
      }
      if (typeof obj === "number" && Number.isSafeInteger(obj) && !Object.is(obj, -0)) {
        return String(obj);
      }
      if (typeof obj === "number" || (obj instanceof Number && obj.constructor === Number)) {
        if (!Number.isFinite(obj.valueOf())) {
          if (asJson !== null) {
            const castedObj = asJson(obj, false);
            if (!Object.is(castedObj, obj)) {
              return generateJsonStrict(castedObj, asJson, increaseDepth(depth));
            }
          }
          throw new GeneratorError(`${toS(obj)} not allowed in JSON`);
        }
        return fpconvDtoa(obj.valueOf());
      }
      const klass = rbObjClass(obj);
      if (klass === Hash || klass === Map) {
        depth = increaseDepth(depth);
        const pairs = obj instanceof Map ? [...obj] : Object.entries(obj);
        const members = pairs.map(([key, val]: [unknown, unknown]) => {
          let keyAsJsonCalled = false;
          if (typeof key === "symbol") key = key.description!;
          while (typeof key !== "string") {
            if (asJson !== null && !keyAsJsonCalled) {
              key = asJson(key, true);
              keyAsJsonCalled = true;
            } else {
              throw new GeneratorError(`${rbObjClassname(key)} not allowed as object key in JSON`);
            }
          }
          return `${rawGenerateJsonString(key)}:${generateJsonStrict(val, asJson, depth)}`;
        });
        return `{${members.join(",")}}`;
      }
      if (klass === Fragment) return (obj as Fragment).json;
      if (asJson !== null && !asJsonCalled) {
        obj = asJson(obj, false);
        asJsonCalled = true;
        continue;
      }
      throw new GeneratorError(`${rbObjClassname(obj)} not allowed in JSON`);
    }
  }

  /**
   * vendor/json/v3.0.1/ext/json/ext/generator/generator.c:893
   *
   * @perf 10% — PERMANENT
   */
  function rawGenerateJsonString(string: string): string {
    // eslint-disable-next-line no-control-regex -- generator.c escapes U+0000 to U+001F
    return /["\\\u0000-\u001f\ud800-\udfff]/.test(string)
      ? globalJSON.stringify(string)
      : `"${string}"`;
  }

  export function dump(value: unknown): string {
    return generateJson(value, 0, 0, true);
  }

  export function load(dumped: string | Uint8Array): unknown {
    const source = typeof dumped === "string" ? dumped : new TextDecoder().decode(dumped);
    return globalJSON.parse(source, (_key, value) => {
      if (value !== null && typeof value === "object" && typeof value.json_class === "string") {
        const klass = deepConstGet(value.json_class) as { jsonCreate?: (hash: object) => unknown };
        if (typeof klass?.jsonCreate === "function") return klass.jsonCreate(value);
      }
      return value;
    });
  }
}

classpaths.set(JSON.JSONError, { path: "JSON::JSONError", permanent: true });
classpaths.set(JSON.GeneratorError, { path: "JSON::GeneratorError", permanent: true });
classpaths.set(JSON.ParserError, { path: "JSON::ParserError", permanent: true });
classpaths.set(JSON.NestingError, { path: "JSON::NestingError", permanent: true });
