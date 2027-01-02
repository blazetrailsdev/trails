import {
  Multipart,
  Rack,
  Utils,
  type Params,
  type QueryParser,
  type RackEnv,
} from "@blazetrails/rack";
import { deleteIf } from "@blazetrails/ruby-compat/hash";
import { classModule, constDefined } from "@blazetrails/ruby-compat/include";
import { isPlainHash, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import type { StringIO } from "@blazetrails/ruby-compat/string-io";
import { b } from "@blazetrails/ruby-compat/string/b";
import { isValidEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { constGet } from "@blazetrails/ruby-compat/variable";

type ErrorClass = abstract new (...args: never) => globalThis.Error;

export class InvalidParameterShape extends StandardError {}

class RecordingQueryParser {
  readonly fields: [name: string, rest: []][];
  /** @internal */
  private _parser: QueryParser;

  constructor(parser: QueryParser) {
    this._parser = parser;
    this.fields = [];
  }

  makeParams(): Params {
    return this._parser.makeParams();
  }

  get paramDepthLimit(): number {
    return this._parser.paramDepthLimit;
  }

  normalizeParams(params: Params, name: string, value: unknown, ...rest: []): void {
    this.fields.push([name, rest]);
    try {
      this._parser.normalizeParams(params, name, value, ...rest);
    } catch (error) {
      if (!ParameterParsing.errors().some((klass) => error instanceof klass)) throw error;
      throw new InvalidParameterShape((error as globalThis.Error).message, { cause: error });
    }
  }
}

class DiscardIO {
  write(content: string | Uint8Array): number {
    return content.length;
  }

  binmode(): this {
    return this;
  }

  close(): void {}

  rewind(): this {
    return this;
  }
}

export class ParameterParsing {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly InvalidParameterShape: typeof InvalidParameterShape = InvalidParameterShape;

  static readonly ERROR_NAMES = Object.freeze([
    "InvalidParameterError",
    "ParameterTypeError",
    "ParamsTooDeepError",
    "QueryLimitError",
  ] as const);

  static errors(): ErrorClass[] {
    const parsers: object[] = [Utils];
    if (constDefined(Rack, "QueryParser", false)) {
      parsers.push(constGet(Rack, "QueryParser", false) as object);
    }

    const errors = parsers.reduce<ErrorClass[]>((result, parser) => {
      for (const name of this.ERROR_NAMES) {
        if (constDefined(parser, name, false)) {
          result.push(constGet(parser, name, false) as ErrorClass);
        }
      }
      return result;
    }, []);

    const hasNamedDepthError = parsers.some((parser) =>
      constDefined(parser, "ParamsTooDeepError", false),
    );
    if (!hasNamedDepthError) errors.push(RangeError);
    return [...new Set(errors)];
  }

  /** @missingRailsArgs valid_encoding? — PERMANENT */
  static isValidEncoding(object: unknown): boolean {
    const pending = [object];
    while (pending.length > 0) {
      const value = pending.pop();
      if (typeof value === "string") {
        if (!isValidEncoding(b(value), "UTF-8")) return false;
      } else if (Array.isArray(value)) {
        for (const element of value) pending.push(element);
      } else if (isPlainHash(value)) {
        for (const [key, nestedValue] of Object.entries(value)) {
          pending.push(key);
          pending.push(nestedValue);
        }
      }
    }
    return true;
  }

  static readBounded(
    input: Pick<StringIO, "read" | "rewind"> | null | undefined,
    limit: number,
  ): Uint8Array {
    let body = new Uint8Array(0);
    if (!input) return body;

    while (body.length < limit) {
      const chunk = input.read(limit - body.length);
      if (chunk == null || chunk.length === 0) break;

      const bytes = b(chunk);
      const grown = new Uint8Array(body.length + bytes.length);
      grown.set(body);
      grown.set(bytes, body.length);
      body = grown;
    }
    return body;
  }

  static parseNestedQuery(data: string): Record<string, unknown> {
    const parsed = Utils.parseNestedQuery(data);
    const parts = data.split(Utils.DEFAULT_SEP);
    if (parts.length > 1) {
      Utils.parseNestedQuery(parts.reverse().join("&"));
    }
    return parsed;
  }

  static validateMultipartShapes(env: RackEnv): void {
    const input = env["rack.input"] as StringIO | null | undefined;
    if (!input) return;

    try {
      const parser = new RecordingQueryParser(Utils.defaultQueryParser());
      const validationEnv = { ...env };
      deleteIf(validationEnv, (key) => key.startsWith("rack.request."));
      validationEnv["rack.multipart.tempfile_factory"] = () => new DiscardIO();

      input.rewind();
      Multipart.parseMultipart(validationEnv, parser);
      const replayParser = Utils.defaultQueryParser();
      const replayParams = replayParser.makeParams();
      for (const [name, rest] of parser.fields.reverse()) {
        try {
          replayParser.normalizeParams(replayParams, name, "", ...rest);
        } catch (error) {
          if (!this.errors().some((klass) => error instanceof klass)) throw error;
          throw new InvalidParameterShape((error as globalThis.Error).message, { cause: error });
        }
      }
    } finally {
      if (rbObjRespondTo(input, "rewind")) input.rewind();
    }
  }
}
