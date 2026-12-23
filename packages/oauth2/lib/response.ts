import { fromXml } from "@blazetrails/activesupport";
import { Utils } from "@blazetrails/rack";
import { Hash, valuesAt } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { rbProcArity } from "@blazetrails/ruby-compat/method";
import { rbObjRespondTo, rbProcCall, rtest } from "@blazetrails/ruby-compat/object";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import { StringKeyed } from "./snaky-hash/string-keyed.js";

type Parser = (body: never, response: never) => unknown;
type HashKlass = { get(hash: never): unknown } | (new () => Hash<string, unknown>);

/** @noRailsEquivalent PERMANENT */
export interface ResponseOptions {
  parse?: unknown;
  snaky?: unknown;
  snakyHashKlass?: HashKlass | null;
  [option: string]: unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface HttpResponse {
  readonly status: number;
  readonly headers: object;
  readonly body: unknown;
}

export class Response {
  static readonly DEFAULT_OPTIONS: Readonly<{
    parse: string;
    snaky: boolean;
    snakyHashKlass: HashKlass;
  }> = Object.freeze({
    parse: "automatic",
    snaky: true,
    snakyHashKlass: StringKeyed,
  });

  readonly response: HttpResponse;
  options: ResponseOptions;
  declare private _parsed?: unknown;
  declare private _parser?: unknown;

  /** @internal */
  static _parsers: Record<string, Parser> = Object.assign(Object.create(null), {
    query: (body: string) => Utils.parseQuery(body),
    text: (body: unknown) => body,
  });

  /** @internal */
  static _contentTypes: Record<string, string> = Object.assign(Object.create(null), {
    "application/x-www-form-urlencoded": "query",
    "text/plain": "text",
  });

  static registerParser(key: string, mimeTypes: string | string[], block: Parser): void {
    this._parsers[key] = block;
    for (const mimeType of [mimeTypes].flat()) {
      this._contentTypes[mimeType] = key;
    }
  }

  constructor(
    response: HttpResponse,
    { parse = "automatic", snaky = true, snakyHashKlass = null, ...options }: ResponseOptions = {},
  ) {
    this.response = response;
    this.options = {
      parse,
      snaky,
      snakyHashKlass,
      ...options,
    };
  }

  headers(): object {
    return this.response.headers;
  }

  status(): number {
    return this.response.status;
  }

  body(): unknown {
    const body = this.response.body;
    return rtest(body) ? body : "";
  }

  parsed(): unknown {
    if (Object.hasOwn(this, "_parsed")) return this._parsed;

    const responseParser = this.parser();
    let parsed: unknown = null;
    if (typeof responseParser === "function" || rbObjRespondTo(responseParser, "call")) {
      switch (rbProcArity(responseParser)) {
        case 0:
          parsed = rbProcCall(responseParser);
          break;
        case 1:
          parsed = rbProcCall(responseParser, this.body());
          break;
        default:
          parsed = rbProcCall(responseParser, this.body(), this.response);
      }
    }
    this._parsed = parsed;

    if (rtest(this.options.snaky) && rbObjIsKindOf(this._parsed, Hash)) {
      const hashKlass = this.options.snakyHashKlass ?? Response.DEFAULT_OPTIONS.snakyHashKlass;
      this._parsed =
        "get" in hashKlass
          ? hashKlass.get(this._parsed as never)
          : new hashKlass().update(this._parsed);
    }

    return this._parsed;
  }

  contentType(): string | null {
    const responseHeaders = this.response.headers as Record<string, string> | null;
    if (responseHeaders == null) return null;

    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- responseHeaders may be a Hash (Map), which valuesAt dispatches
    const contentType = valuesAt(responseHeaders, "content-type", "Content-Type").filter(
      (value) => value != null,
    )[0];
    return (contentType ?? "").split(";")[0].trim().toLowerCase();
  }

  parser(): unknown {
    if (Object.hasOwn(this, "_parser")) return this._parser;

    const parseOption = this.options.parse;
    let parser: unknown = null;
    if (typeof parseOption === "function" || rbObjRespondTo(parseOption, "call")) {
      parser = parseOption;
    } else if (rtest(parseOption)) {
      parser = Response._parsers[parseOption as string];
    }
    this._parser = parser ?? null;

    this._parser ??= Response._parsers[Response._contentTypes[this.contentType()!]] ?? null;
    return this._parser;
  }
}

Response.registerParser(
  "xml",
  [
    "text/xml",
    "application/rss+xml",
    "application/rdf+xml",
    "application/atom+xml",
    "application/xml",
  ],
  (body: unknown) => {
    if (!(typeof body === "string" || body instanceof Uint8Array)) return body;

    return fromXml(body);
  },
);

Response.registerParser(
  "json",
  [
    "application/json",
    "text/javascript",
    "application/hal+json",
    "application/vnd.collection+json",
    "application/vnd.api+json",
    "application/problem+json",
  ],
  (body: unknown) => {
    if (!(typeof body === "string" || body instanceof Uint8Array)) return body;

    if (body.length === 0) return body;

    return JSON.parse(typeof body === "string" ? body : strNew(body));
  },
);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Response, null, "OAuth2::Response"]]);
