import { CONTENT_TYPE, Utils, type RackResponse, type Request } from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { kernelCatch, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { toI } from "@blazetrails/ruby-compat/numeric";
import {
  isPlainHash,
  rbModName,
  rbObjAsString,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Set } from "@blazetrails/ruby-compat/set";
import { b } from "@blazetrails/ruby-compat/string/b";
import { casecmp } from "@blazetrails/ruby-compat/string/case-mapping";
import { isValidEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { ReservedKeyError } from "../errors.js";
import { Flipper } from "../flipper.js";
import type { FlipperInstance } from "../middleware/setup-env.js";
import { Typecast } from "../typecast.js";
import { ErrorResponse, type Error } from "./error-response.js";
import { InvalidParameterShape, ParameterParsing } from "./parameter-parsing.js";

type RequestMethod = () => RackResponse | Promise<RackResponse>;
type Shape = typeof Object | typeof Array | typeof String;

export type ErrorKey = keyof typeof ErrorResponse.ERRORS;

interface FeatureNameFromRouteHost {
  readonly request: Request;
  /** @internal */
  _featureName?: string | null;
  jsonErrorResponse(errorKey: ErrorKey): never;
}

function featureName(this: FeatureNameFromRouteHost): string | null {
  try {
    return (this._featureName ??= (() => {
      const match = this.request.pathInfo.match((this.constructor as typeof Action).routeRegex());
      if (!match) return null;
      const value = Utils.unescape(match.groups!["feature_name"]);
      if (!isValidEncoding(b(value), "UTF-8")) this.jsonErrorResponse("requestInvalid");
      return value;
    })());
  } catch (e) {
    if (!(e instanceof ArgumentError)) throw e;
    return this.jsonErrorResponse("requestInvalid");
  }
}

const FeatureNameFromRoute = {
  /** @internal */
  featureName,
};

export class Action {
  static readonly FeatureNameFromRoute: typeof FeatureNameFromRoute = FeatureNameFromRoute;

  static readonly VALID_REQUEST_METHOD_NAMES: ReadonlySet<string> = new Set([
    "head",
    "get",
    "post",
    "put",
    "delete",
  ]).freeze();
  static readonly MUTATION_REQUEST_METHOD_NAMES: ReadonlySet<string> = new Set([
    "post",
    "put",
    "delete",
  ]).freeze();

  /** @internal */
  private static _routeRegex?: RegExp;

  static route(regex: RegExp): RegExp {
    return (this._routeRegex = regex);
  }

  static isRouteMatch(path: string): RegExpMatchArray | null {
    return path.match(this.routeRegex());
  }

  static routeRegex(): RegExp {
    if (Object.hasOwn(this, "_routeRegex")) return this._routeRegex!;
    throw new RuntimeError(`${rbModName(this)}.route is not set`);
  }

  static async run(flipper: FlipperInstance, request: Request): Promise<RackResponse> {
    return await new this(flipper, request).run();
  }

  readonly flipper: FlipperInstance;

  readonly request: Request;

  /** @internal */
  private _code: number;
  /** @internal */
  private _headers: Record<string, string>;
  /** @internal */
  private _existingFeatureNames?: ReadonlySet<string>;
  /** @internal */
  private _safeParams?: Record<string, unknown>;
  /** @internal */
  private _multipartPrevalidated?: boolean;
  /** @internal */
  private _paramsParseFailed?: boolean;
  /** @internal */
  private _requestMethodName?: string;

  get params(): Record<string, unknown> {
    return this.request.params;
  }

  constructor(flipper: FlipperInstance, request: Request) {
    this.flipper = flipper;
    this.request = request;
    this._code = 200;
    this._headers = { [CONTENT_TYPE]: Flipper.Api!.CONTENT_TYPE };
  }

  async run(): Promise<RackResponse> {
    return (await kernelCatch(":halt", async () => {
      if (!(this.isValidRequestMethod() && rbObjRespondTo(this, this.requestMethodName()))) {
        this.methodNotAllowed();
      }

      if (this.isMutationRequest() && this.isParamsInvalid()) {
        this.jsonErrorResponse("requestInvalid");
      }
      try {
        return await (this as this & Record<string, RequestMethod>)[this.requestMethodName()]();
      } catch (e) {
        if (!(e instanceof ReservedKeyError)) throw e;
        return this.jsonErrorResponse("nameReserved");
      }
    })) as RackResponse;
  }

  halt(response: RackResponse): never {
    return kernelThrow(":halt", response);
  }

  jsonResponse(object: unknown, status: number = 200): never {
    this.header(CONTENT_TYPE, Flipper.Api!.CONTENT_TYPE);
    this.status(status);
    const body = Typecast.toJSON(object)!;
    return this.halt([this._code, this._headers, [body]]);
  }

  jsonErrorResponse(errorKey: ErrorKey): never {
    const error = fetch<Error>(ErrorResponse.ERRORS, errorKey);
    return this.jsonResponse(error.asJson(), error.httpStatus);
  }

  status(code: number | string): void {
    this._code = toI(code) as number;
  }

  header(name: string, value: string): void {
    this._headers[name] = value;
  }

  /** @internal */
  private methodNotAllowed(): never {
    const allowed = [...Action.VALID_REQUEST_METHOD_NAMES].filter((name) =>
      rbObjRespondTo(this, this.actionMethodName(name)),
    );
    this.header("allow", allowed.map((name) => name.toUpperCase()).join(", "));
    return this.jsonErrorResponse("methodNotAllowed");
  }

  /** @internal */
  protected async isFeatureExists(featureName: string): Promise<boolean> {
    return (await this.existingFeatureNames()).has(featureName);
  }

  /**
   * @internal
   * @missingRailsCall to_set — PERMANENT
   */
  private async existingFeatureNames(): Promise<ReadonlySet<string>> {
    return (this._existingFeatureNames ??= new Set(
      [...(await this.flipper.features())].map((feature) => feature.key),
    ));
  }

  /** @internal */
  protected safeParams(): Record<string, unknown> {
    try {
      return (this._safeParams ??= this.params);
    } catch (e) {
      if (this.parameterParserErrors().some((klass) => e instanceof klass)) {
        if (this._multipartPrevalidated) throw e;

        this._paramsParseFailed = true;
        return (this._safeParams = {});
      } else if (e instanceof RangeError) {
        if (!(
          this.isMutationRequest() && typeof this.request.env["rack.request.form_vars"] === "string"
        )) {
          throw e;
        }

        this._paramsParseFailed = true;
        return (this._safeParams = {});
      }
      throw e;
    }
  }

  /** @internal */
  private isParamsParseFailed(): boolean {
    this.safeParams();
    return this._paramsParseFailed === true;
  }

  /** @internal */
  private isParamsInvalid(): boolean {
    if (this.isMultipartRequest()) {
      try {
        ParameterParsing.validateMultipartShapes(this.request.env);
        this._multipartPrevalidated = true;
      } catch (e) {
        if (!(e instanceof InvalidParameterShape)) throw e;
        return true;
      }
    }

    if (this.isParamsParseFailed()) return true;
    if (!ParameterParsing.isValidEncoding(this.safeParams())) return true;

    const formVars = this.request.env["rack.request.form_vars"];
    if (typeof formVars === "string") {
      try {
        ParameterParsing.parseNestedQuery(formVars);
      } catch (e) {
        if (this.parameterParserErrors().some((klass) => e instanceof klass)) {
          return true;
        } else if (e instanceof RangeError) {
          return true;
        }
        throw e;
      }
    }

    const compatible = this.isCompatibleParameterShapes(this.request.GET, this.request.POST);
    return !compatible;
  }

  /** @internal */
  protected stringParam(name: string): string | null {
    if (this.isMutationRequest() && this.isContainerParam(name)) {
      this.jsonErrorResponse("requestInvalid");
    }

    const value = this.safeParams()[name];
    if (value == null) return null;
    if (this.isValidParamString(value)) return value;

    if (this.isMutationRequest()) this.jsonErrorResponse("requestInvalid");
    return null;
  }

  /** @internal */
  protected isValidParamString(value: unknown): value is string {
    return typeof value === "string" && isValidEncoding(b(value), "UTF-8");
  }

  /** @internal */
  private isContainerParam(name: string): boolean {
    const bodyParams = this.request.env["parsed_request_body"];
    if (!(isPlainHash(bodyParams) && Object.hasOwn(bodyParams, name))) return false;

    const value = bodyParams[name];
    return Array.isArray(value) || isPlainHash(value);
  }

  /** @internal */
  private parameterParserErrors(): ReturnType<typeof ParameterParsing.errors> {
    const errors = ParameterParsing.errors();
    return this.isMutationRequest() ? errors.filter((error) => error !== RangeError) : errors;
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
  private requestMethodName(): string {
    return (this._requestMethodName ??= this.actionMethodName(
      this.request.requestMethod.toLowerCase(),
    ));
  }

  /** @internal */
  private actionMethodName(name: string): string {
    return name === "head" ? "get" : name;
  }

  /** @internal */
  private isValidRequestMethod(): boolean {
    return Action.VALID_REQUEST_METHOD_NAMES.has(this.requestMethodName());
  }

  /** @internal */
  private isMutationRequest(): boolean {
    return Action.MUTATION_REQUEST_METHOD_NAMES.has(this.requestMethodName());
  }

  /** @internal */
  private isMultipartRequest(): boolean {
    return casecmp(this.requestMediaType(), "multipart/form-data") === 0;
  }

  /** @internal */
  private requestMediaType(): string {
    return strip(rbObjAsString(this.request.env["CONTENT_TYPE"]).split(";", 2)[0]);
  }
}
