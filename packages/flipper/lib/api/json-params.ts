import {
  CONTENT_TYPE as RACK_CONTENT_TYPE,
  Utils,
  type RackApp,
  type RackEnv,
  type RackMiddleware,
  type RackResponse,
} from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import {
  isPlainHash,
  rbObjAsString,
  rbObjRespondTo,
  rbProcCall,
} from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { b } from "@blazetrails/ruby-compat/string/b";
import { casecmp } from "@blazetrails/ruby-compat/string/case-mapping";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { Flipper } from "../flipper.js";
import { Typecast } from "../typecast.js";
import { ErrorResponse, type Error } from "./error-response.js";
import { ParameterParsing, type Input } from "./parameter-parsing.js";

type Shape = typeof Object | typeof Array | typeof String;

class InvalidRequestBody extends StandardError {}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface JsonParams extends Pick<Included<typeof Utils>, "parseQuery" | "buildQuery"> {}

export class JsonParams {
  static {
    include(this, Utils);
  }

  static readonly CONTENT_TYPE = "CONTENT_TYPE";
  static readonly CONTENT_ENCODING = "HTTP_CONTENT_ENCODING";
  static readonly PATH_INFO = "PATH_INFO";
  static readonly QUERY_STRING = "QUERY_STRING";
  static readonly REQUEST_BODY = "rack.input";
  static readonly REQUEST_METHOD = "REQUEST_METHOD";
  static readonly MAX_MUTATION_BODY_BYTES: number = 1024 * 1024;
  static readonly MUTATION_REQUEST_METHODS: readonly string[] = Object.freeze([
    "POST",
    "PUT",
    "DELETE",
  ]);

  /** @internal */
  private _app: RackApp | RackMiddleware;

  constructor(app: RackApp | RackMiddleware) {
    this._app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    try {
      if (this.isMutationRequest(env)) this.validateMutationQuery(env);

      if (this.isJsonRequest(env) && !this.isImportRequest(env)) {
        if (!this.isSupportedContentEncoding(env)) return this.invalidRequestResponse();

        const body = this.readBody(
          env,
          this.isMutationRequest(env) ? JsonParams.MAX_MUTATION_BODY_BYTES + 1 : null,
        );
        if (this.isMutationRequest(env) && b(body).length > JsonParams.MAX_MUTATION_BODY_BYTES) {
          return this.invalidRequestResponse();
        }

        try {
          this.updateParams(env, body, { strict: this.isMutationRequest(env) });
        } catch (e) {
          if (!(e instanceof InvalidRequestBody)) throw e;
          return this.invalidRequestResponse();
        }
      }

      return (await rbProcCall(this._app, env)) as RackResponse;
    } catch (e) {
      if (!(e instanceof InvalidRequestBody)) throw e;
      return this.invalidRequestResponse();
    }
  }

  /** @internal */
  private validateMutationQuery(env: RackEnv): void {
    try {
      const params = ParameterParsing.parseNestedQuery(rbObjAsString(env[JsonParams.QUERY_STRING]));
      if (!ParameterParsing.isValidEncoding(params)) throw new InvalidRequestBody();
    } catch (e) {
      if (!ParameterParsing.errors().some((klass) => e instanceof klass)) throw e;
      throw new InvalidRequestBody(undefined, { cause: e });
    }
  }

  /** @internal */
  private updateParams(
    env: RackEnv,
    data: string | Uint8Array,
    { strict }: { strict: boolean },
  ): void {
    if (data.length === 0) return;

    const parsedRequestBody = this.parseJsonBody(data);
    if (!isPlainHash(parsedRequestBody)) {
      if (strict) throw new InvalidRequestBody();

      return;
    }

    if (strict) {
      if (!ParameterParsing.isValidEncoding(parsedRequestBody)) throw new InvalidRequestBody();

      const queryParams = this.parseNestedQuery(rbObjAsString(env[JsonParams.QUERY_STRING]), {
        strict,
      });
      if (!this.isCompatibleParameterShapes(queryParams, parsedRequestBody)) {
        throw new InvalidRequestBody();
      }
    }

    const parsedQueryString = this.parseQueryString(rbObjAsString(env[JsonParams.QUERY_STRING]), {
      strict,
    });
    if (!parsedQueryString) return;

    Object.assign(parsedQueryString, parsedRequestBody);
    const queryString = this.buildQueryString(parsedQueryString, { strict });
    if (queryString == null) return;

    env["parsed_request_body"] = parsedRequestBody;
    env[JsonParams.QUERY_STRING] = queryString;
    delete env["rack.request.query_hash"];
    delete env["rack.request.query_string"];
  }

  /** @internal */
  private parseJsonBody(data: string | Uint8Array): unknown {
    try {
      return Typecast.fromJson(data);
    } catch (e) {
      if (!(e instanceof JSON.ParserError)) throw e;
      return null;
    }
  }

  /** @internal */
  private parseNestedQuery(data: string, { strict }: { strict: boolean }): Record<string, unknown> {
    try {
      return ParameterParsing.parseNestedQuery(data);
    } catch (e) {
      if (!ParameterParsing.errors().some((klass) => e instanceof klass)) throw e;
      if (strict) throw new InvalidRequestBody(undefined, { cause: e });

      throw e;
    }
  }

  /** @internal */
  private parseQueryString(
    data: string,
    { strict }: { strict: boolean },
  ): ReturnType<typeof Utils.parseQuery> | null {
    try {
      return this.parseQuery(data);
    } catch (e) {
      if (!(
        ParameterParsing.errors().some((klass) => e instanceof klass) || e instanceof ArgumentError
      ))
        throw e;
      if (strict) throw new InvalidRequestBody(undefined, { cause: e });

      return null;
    }
  }

  /** @internal */
  private buildQueryString(
    params: Parameters<typeof Utils.buildQuery>[0],
    { strict }: { strict: boolean },
  ): string | null {
    try {
      return this.buildQuery(params);
    } catch (e) {
      if (!ParameterParsing.errors().some((klass) => e instanceof klass)) throw e;
      if (strict) throw new InvalidRequestBody(undefined, { cause: e });

      return null;
    }
  }

  /** @internal */
  private isCompatibleParameterShapes(
    left: Record<string, unknown>,
    right: Record<string, unknown>,
  ): boolean {
    return Object.keys(left)
      .filter((key) => Object.hasOwn(right, key))
      .every((key) => {
        const leftValue = left[key];
        const rightValue = right[key];
        const leftShape = this.parameterShape(leftValue);
        const rightShape = this.parameterShape(rightValue);

        return (
          leftShape === rightShape &&
          (leftShape !== Object ||
            this.isCompatibleParameterShapes(
              leftValue as Record<string, unknown>,
              rightValue as Record<string, unknown>,
            ))
        );
      });
  }

  /** @internal */
  private parameterShape(value: unknown): Shape {
    if (isPlainHash(value)) return Object;
    if (Array.isArray(value)) return Array;

    return String;
  }

  /** @internal */
  private readBody(env: RackEnv, length: number | null): string | Uint8Array {
    const input = env[JsonParams.REQUEST_BODY] as Input | null | undefined;
    if (!input) return "";

    const body =
      length != null ? ParameterParsing.readBounded(input, length) : (input.read() ?? "");
    if (rbObjRespondTo(input, "rewind")) {
      input.rewind();
    } else {
      env[JsonParams.REQUEST_BODY] = new StringIO(body);
    }
    return body;
  }

  /** @internal */
  private isMutationRequest(env: RackEnv): boolean {
    return JsonParams.MUTATION_REQUEST_METHODS.includes(env[JsonParams.REQUEST_METHOD] as string);
  }

  /**
   * @internal
   * @missingRailsArgs casecmp — PERMANENT
   */
  private isJsonRequest(env: RackEnv): boolean {
    return casecmp(this.mediaType(env), "application/json") === 0;
  }

  /** @internal */
  private mediaType(env: RackEnv): string {
    return strip(rbObjAsString(env[JsonParams.CONTENT_TYPE]).split(";", 2)[0]);
  }

  /** @internal */
  private isImportRequest(env: RackEnv): boolean {
    return /^\/import\/?$/.test(rbObjAsString(env[JsonParams.PATH_INFO]));
  }

  /** @internal */
  private isSupportedContentEncoding(env: RackEnv): boolean {
    const contentEncoding = strip(rbObjAsString(env[JsonParams.CONTENT_ENCODING])).toLowerCase();
    return contentEncoding === "" || contentEncoding === "identity";
  }

  /** @internal */
  private invalidRequestResponse(): RackResponse {
    const error = fetch<Error>(ErrorResponse.ERRORS, "requestInvalid");
    const body = Typecast.toJSON(error.asJson())!;
    return [error.httpStatus, { [RACK_CONTENT_TYPE]: Flipper.Api!.CONTENT_TYPE }, [body]];
  }
}
