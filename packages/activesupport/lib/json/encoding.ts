import { fetch } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { JSON as RubyJSON } from "@blazetrails/ruby-compat/json";
import {
  rbCFalseClass,
  rbCFloat,
  rbCInteger,
  rbCNilClass,
  rbCString,
  rbCSymbol,
  rbCTrueClass,
  rbObjClass,
  toS,
} from "@blazetrails/ruby-compat/object";
import { asJson, Float, isPlainObject, Numeric } from "../core-ext/object/json.js";
import { SystemStackError } from "@blazetrails/ruby-compat/exception";
import { delegate } from "../module-ext.js";
import { ActiveSupport } from "../namespaces.js";

export interface EncodeOptions {
  only?: string | number | Array<string | number>;
  except?: string | number | Array<string | number>;
  escapeHtmlEntities?: boolean;
  escape?: boolean;
  [key: string]: unknown;
}

export class JSONGemEncoder {
  readonly options: EncodeOptions;

  constructor(options?: EncodeOptions | null) {
    this.options = options ?? {};
  }

  encode(value: unknown): string {
    if (Object.keys(this.options).length !== 0) {
      value = asJson(value, Object.freeze(rbObjDup(this.options)));
    }
    let json = this.stringify(this.jsonify(value));

    const escape = Object.hasOwn(this.options, "escape") ? this.options.escape : true;
    if (escape == null || escape === false) return json;

    const escapeHtmlEntities = fetch<unknown>(
      this.options as Record<string, unknown>,
      "escapeHtmlEntities",
      Encoding.escapeHtmlEntitiesInJson,
    );
    if (escapeHtmlEntities != null && escapeHtmlEntities !== false) {
      if (Encoding.escapeJsSeparatorsInJson) {
        json = json.replace(Encoding.FULL_ESCAPE_REGEX, (c) => Encoding.ESCAPED_CHARS[c]);
      } else {
        json = json.replace(Encoding.HTML_ENTITIES_REGEX, (c) => Encoding.ESCAPED_CHARS[c]);
      }
    } else if (Encoding.escapeJsSeparatorsInJson) {
      json = json.replace(Encoding.JS_SEPARATORS_REGEX, (c) => Encoding.ESCAPED_CHARS[c]);
    }
    return json;
  }

  private jsonify(value: unknown): unknown {
    if (typeof value === "string" || value == null || value === true || value === false) {
      return value;
    } else if (typeof value === "number" || value instanceof Number) {
      return Float.asJson(value as number);
    } else if (typeof value === "bigint") {
      return Numeric.asJson(value);
    } else if (value instanceof Map) {
      const result: Record<string, unknown> = {};
      for (const [k, v] of value) {
        result[toS(k)] = this.jsonify(v);
      }
      return result;
    } else if (isPlainObject(value)) {
      return this._jsonifyPlainObject(value as Record<string, unknown>);
    } else if (Array.isArray(value)) {
      return this._jsonifyArray(value);
    } else {
      if (value instanceof RubyJSON.Fragment) {
        return value;
      } else {
        return this.jsonify(asJson(value));
      }
    }
  }

  /** @perf 72% — PERMANENT */
  private _jsonifyPlainObject(value: Record<string, unknown>): unknown {
    let result: Record<string, unknown> | null = null;
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = value[k];
      const jsonified = this.jsonify(v);
      if (result === null) {
        if (jsonified === v) continue;
        result = {};
        for (let j = 0; j < i; j++) result[keys[j]] = value[keys[j]];
      }
      result[k] = jsonified;
    }
    return result ?? value;
  }

  /** @perf 72% — PERMANENT */
  private _jsonifyArray(value: unknown[]): unknown {
    let result: unknown[] | null = null;
    for (let i = 0; i < value.length; i++) {
      const v = value[i];
      const jsonified = this.jsonify(v);
      if (result === null) {
        if (jsonified === v) continue;
        result = value.slice(0, i);
      }
      result.push(jsonified);
    }
    return result ?? value;
  }

  private stringify(jsonified: unknown): string {
    return RubyJSON.generate(jsonified);
  }
}

export class JSONGemCoderEncoder {
  static readonly JSON_NATIVE_TYPES: readonly unknown[] = Object.freeze([
    Hash,
    Array,
    rbCFloat,
    rbCString,
    rbCSymbol,
    rbCInteger,
    rbCNilClass,
    rbCTrueClass,
    rbCFalseClass,
    RubyJSON.Fragment,
  ]);

  static readonly CODER = new RubyJSON.Coder((value, isKey) => {
    if (isKey) {
      if (typeof value === "string") {
        return value;
      } else {
        return toS(value);
      }
    }

    let jsonValue = asJson(value);

    if (jsonValue === value) {
      return new RubyJSON.Fragment(RubyJSON.generate(jsonValue));
    }
    let count = 5;
    while (!JSONGemCoderEncoder.JSON_NATIVE_TYPES.includes(rbObjClass(jsonValue))) {
      if (count === 0) throw new SystemStackError();
      jsonValue = asJson(jsonValue);
      count -= 1;
    }
    return jsonValue;
  });

  readonly escape: unknown;
  readonly options: EncodeOptions;

  constructor(options: EncodeOptions | null = null) {
    if (options != null) {
      options = rbObjDup(options);
      this.escape = Object.hasOwn(options, "escape") ? options.escape : true;
      delete options.escape;
      this.options = Object.freeze(options);
    } else {
      this.escape = true;
      this.options = Object.freeze({});
    }
  }

  encode(value: unknown): string {
    if (Object.keys(this.options).length !== 0) value = asJson(value, this.options);

    let json = JSONGemCoderEncoder.CODER.dump(value);

    if (this.escape == null || this.escape === false) return json;

    const escapeHtmlEntities = Object.hasOwn(this.options, "escapeHtmlEntities")
      ? this.options.escapeHtmlEntities
      : Encoding.escapeHtmlEntitiesInJson;
    if (escapeHtmlEntities != null && escapeHtmlEntities !== false) {
      if (Encoding.escapeJsSeparatorsInJson) {
        json = json.replace(Encoding.FULL_ESCAPE_REGEX, (c) => Encoding.ESCAPED_CHARS[c]);
      } else {
        json = json.replace(Encoding.HTML_ENTITIES_REGEX, (c) => Encoding.ESCAPED_CHARS[c]);
      }
    } else if (Encoding.escapeJsSeparatorsInJson) {
      json = json.replace(Encoding.JS_SEPARATORS_REGEX, (c) => Encoding.ESCAPED_CHARS[c]);
    }
    return json;
  }
}

export function encode(value: unknown, options?: EncodeOptions | null): string {
  if (options == null || Object.keys(options).length === 0) {
    return Encoding.encodeWithoutOptions(value);
  } else if (Object.keys(options).length === 1 && options.escape === false) {
    return Encoding.encodeWithoutEscape(value);
  } else {
    return new Encoding.jsonEncoder(options).encode(value);
  }
}

export { encode as dump };

let _useStandardJsonTimeFormat = true;
let _escapeHtmlEntitiesInJson = true;
let _escapeJsSeparatorsInJson = true;
let _jsonEncoder: typeof JSONGemEncoder | typeof JSONGemCoderEncoder = JSONGemCoderEncoder;
let _encoderWithoutOptions: JSONGemEncoder | JSONGemCoderEncoder = new JSONGemCoderEncoder();
let _encoderWithoutEscape: JSONGemEncoder | JSONGemCoderEncoder = new JSONGemCoderEncoder({
  escape: false,
});
let _timePrecision = 3;

export class Encoding {
  static readonly U2028 = "\u2028";
  static readonly U2029 = "\u2029";

  static readonly ESCAPED_CHARS: Record<string, string> = {
    [Encoding.U2028]: "\\u2028",
    [Encoding.U2029]: "\\u2029",
    ">": "\\u003e",
    "<": "\\u003c",
    "&": "\\u0026",
  };

  static readonly HTML_ENTITIES_REGEX = /[><&]/g;
  static readonly FULL_ESCAPE_REGEX = /[\u2028\u2029><&]/g;
  static readonly JS_SEPARATORS_REGEX = /[\u2028\u2029]/g;

  static get useStandardJsonTimeFormat(): boolean {
    return _useStandardJsonTimeFormat;
  }

  static set useStandardJsonTimeFormat(value: boolean) {
    _useStandardJsonTimeFormat = value;
  }

  static get escapeHtmlEntitiesInJson(): boolean {
    return _escapeHtmlEntitiesInJson;
  }

  static set escapeHtmlEntitiesInJson(value: boolean) {
    _escapeHtmlEntitiesInJson = value;
  }

  static get escapeJsSeparatorsInJson(): boolean {
    return _escapeJsSeparatorsInJson;
  }

  static set escapeJsSeparatorsInJson(value: boolean) {
    _escapeJsSeparatorsInJson = value;
  }

  static get timePrecision(): number {
    return _timePrecision;
  }

  static set timePrecision(value: number) {
    _timePrecision = value;
  }

  static get jsonEncoder(): typeof JSONGemEncoder | typeof JSONGemCoderEncoder {
    return _jsonEncoder;
  }

  static set jsonEncoder(encoder: typeof JSONGemEncoder | typeof JSONGemCoderEncoder) {
    _jsonEncoder = encoder;
    _encoderWithoutOptions = new encoder();
    _encoderWithoutEscape = new encoder({ escape: false });
  }

  static encodeWithoutOptions(value: unknown): string {
    return _encoderWithoutOptions.encode(value);
  }

  static encodeWithoutEscape(value: unknown): string {
    return _encoderWithoutEscape.encode(value);
  }
}

delegate.call(
  ActiveSupport,
  "useStandardJsonTimeFormat",
  "useStandardJsonTimeFormat=",
  "timePrecision",
  "timePrecision=",
  "escapeHtmlEntitiesInJson",
  "escapeHtmlEntitiesInJson=",
  "escapeJsSeparatorsInJson",
  "escapeJsSeparatorsInJson=",
  "jsonEncoder",
  "jsonEncoder=",
  { to: "ActiveSupport::JSON::Encoding" },
);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Encoding, null, "ActiveSupport::JSON::Encoding"],
  [() => JSONGemCoderEncoder, null, "ActiveSupport::JSON::Encoding::JSONGemCoderEncoder"],
  [() => JSONGemEncoder, null, "ActiveSupport::JSON::Encoding::JSONGemEncoder"],
]);
