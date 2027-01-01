import { CONTENT_TYPE, type RackResponse, type Request } from "@blazetrails/rack";
import { File } from "@blazetrails/ruby-compat/file";
import { block, fetch, hashAref } from "@blazetrails/ruby-compat/hash";
import { kernelCatch, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { toI } from "@blazetrails/ruby-compat/numeric";
import {
  rbInspect,
  rbModName,
  rbObjAsString,
  rbObjRespondTo,
  TopLevel,
} from "@blazetrails/ruby-compat/object";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Set } from "@blazetrails/ruby-compat/set";
import { TSE } from "@blazetrails/ruby-compat/tse";
import { URI } from "@blazetrails/ruby-compat/uri";
import { rbFBinding } from "@blazetrails/ruby-compat/variable";
import { Sanitize } from "@blazetrails/sanitize";
import { ReservedKeyError } from "../errors.js";
import type { FlipperInstance } from "../middleware/setup-env.js";
import { Typecast } from "../typecast.js";
import { VERSION } from "../version.js";
import SOURCES from "./sources.json" with { type: "json" };
import { Util } from "./util.js";

export const SANITIZE_LIST: Record<string, unknown> = Sanitize.Config.merge(Sanitize.Config.BASIC, {
  elements: Sanitize.Config.BASIC.elements.filter((element) => element !== "a"),
});

interface FeatureNameFromRouteHost {
  readonly request: Request;
  /** @internal */
  _featureName?: string | null;
}

function featureName(this: FeatureNameFromRouteHost): string | null {
  return (this._featureName ??= (() => {
    const match = this.request.pathInfo.match((this.constructor as typeof Action).routeRegex());
    return match ? Util.unescape(match.groups!["feature_name"]) : null;
  })());
}

const FeatureNameFromRoute = {
  /** @internal */
  featureName,
};

type RequestMethod = () => RackResponse | Promise<RackResponse>;
type Banner = { text?: string; class?: string };

const VALID_REQUEST_METHOD_NAMES = new Set(["head", "get", "post", "put", "delete"]).freeze();

const CONTENT_SECURITY_POLICY = `
        default-src 'none';
        img-src 'self';
        font-src 'self';
        script-src 'report-sample' 'self';
        style-src 'self' 'unsafe-inline';
        style-src-attr 'unsafe-inline' ;
        style-src-elem 'self';
        connect-src https://www.flippercloud.io;
`.replaceAll("\n", "");

export class Action {
  static readonly FeatureNameFromRoute: typeof FeatureNameFromRoute = FeatureNameFromRoute;

  static readonly VALID_REQUEST_METHOD_NAMES: ReadonlySet<string> = VALID_REQUEST_METHOD_NAMES;

  static readonly SOURCES: Readonly<Record<string, string>> = Object.freeze({ ...SOURCES });
  static readonly CONTENT_SECURITY_POLICY: string = CONTENT_SECURITY_POLICY;

  /** @internal */
  private static _routeRegex?: RegExp;
  /** @internal */
  private static _viewsPath?: Pathname;
  /** @internal */
  private static _publicPath?: Pathname;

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

  static viewsPath(): Pathname {
    return (this._viewsPath ??= TopLevel.Flipper!.UI!.root.join("views"));
  }

  static publicPath(): Pathname {
    return (this._publicPath ??= TopLevel.Flipper!.UI!.root.join("public"));
  }

  readonly flipper: FlipperInstance;

  readonly request: Request;

  /** @internal */
  private _code: number;
  /** @internal */
  private _headers: Record<string, string>;
  /** @internal */
  private _requestMethodName?: string;

  get params(): Record<string, unknown> {
    return this.request.params;
  }

  constructor(flipper: FlipperInstance, request: Request) {
    this.flipper = flipper;
    this.request = request;
    this._code = 200;
    this._headers = { [CONTENT_TYPE]: "text/plain" };
  }

  bannerText(): string | null {
    const { Middleware, configuration } = TopLevel.Flipper!.UI!;
    return fetch(
      fetch<Banner>(this.request.env, Middleware.BANNER_ENV_KEY, {}),
      "text",
      block(() => configuration.bannerText),
    );
  }

  bannerClass(): string {
    const { Middleware, configuration } = TopLevel.Flipper!.UI!;
    return fetch(
      fetch<Banner>(this.request.env, Middleware.BANNER_ENV_KEY, {}),
      "class",
      block(() => configuration.bannerClass),
    );
  }

  async run(): Promise<RackResponse> {
    return (await kernelCatch(":halt", async () => {
      if (!(this.isValidRequestMethod() && rbObjRespondTo(this, this.requestMethodName()))) {
        this.methodNotAllowed();
      }

      try {
        return await (this as unknown as Record<string, RequestMethod>)[this.requestMethodName()]();
      } catch (error) {
        if (!(error instanceof ReservedKeyError)) throw error;
        this.redirectTo(
          `/features/${Util.escape(error.key)}?error=${Util.escape(this.reservedNameError(error.key))}`,
        );
      }
    })) as RackResponse;
  }

  halt(response: unknown): never {
    kernelThrow(":halt", response);
  }

  async viewResponse(name: string): Promise<never> {
    this.header(CONTENT_TYPE, "text/html");
    this.header("content-security-policy", CONTENT_SECURITY_POLICY);
    const body = await this.viewWithLayout(() => this.viewWithoutLayout(name));
    this.halt([this._code, this._headers, [body]]);
  }

  jsonResponse(object: unknown): never {
    this.header(CONTENT_TYPE, "application/json");
    const body = typeof object === "string" ? object : Typecast.toJSON(object);
    this.halt([this._code, this._headers, [body]]);
  }

  redirectTo(location: string): never {
    this.status(302);
    this.header("location", `${this.scriptName()}${location}`);
    this.halt([this._code, this._headers, [""]]);
  }

  status(code: unknown): void {
    this._code = toI(code) as number;
  }

  header(name: string, value: string): void {
    this._headers[name] = value;
  }

  async viewWithLayout(block: () => Promise<string>): Promise<string> {
    return await this.view("layout", block);
  }

  async viewWithoutLayout(name: string): Promise<string> {
    return await this.view(name);
  }

  /** @missingRailsArgs new — CONVERGEABLE flipper-ui-views-compile-with-erubi-escape */
  async view(name: string, block?: () => Promise<string>): Promise<string> {
    const path = this.viewsPath().join(`${name}.tse`);
    if (!(await File.isExistAsync(path.toString()))) {
      throw new RuntimeError(`Template does not exist: ${path}`);
    }

    const erb = new TSE(await path.read());
    erb.filename = path.toString();
    const content = await block?.();
    return await erb.result(rbFBinding(Object.create(this, { _: { value: () => content } })));
  }

  scriptName(): string {
    return (this.request.env["SCRIPT_NAME"] as string | undefined) ?? "";
  }

  urlFor(...parts: string[]): string {
    return URI.join(this.request.baseUrl, this.scriptName() + "/", ...parts).toString();
  }

  viewsPath(): Pathname {
    return (this.constructor as typeof Action).viewsPath();
  }

  publicPath(): Pathname {
    return (this.constructor as typeof Action).publicPath();
  }

  requestMethodName(): string {
    return (this._requestMethodName ??= this.actionMethodName(
      this.request.requestMethod.toLowerCase(),
    ));
  }

  actionMethodName(name: string): string {
    return name === "head" ? "get" : name;
  }

  methodNotAllowed(): never {
    const allowed = [...VALID_REQUEST_METHOD_NAMES].filter((name) =>
      rbObjRespondTo(this, this.actionMethodName(name)),
    );
    this.status(405);
    this.header("allow", allowed.map((name) => name.toUpperCase()).join(", "));
    this.halt([this._code, this._headers, ["Method Not Allowed"]]);
  }

  async csrfInputTag(): Promise<string> {
    return `<input type="hidden" name="authenticity_token" value="${rbObjAsString(await hashAref(this.request.session, "csrf"))}">`;
  }

  isValidRequestMethod(): boolean {
    return VALID_REQUEST_METHOD_NAMES.has(this.requestMethodName());
  }

  async renderReadOnly(): Promise<never> {
    this.status(403);
    this.halt(await this.viewResponse("read_only"));
  }

  isReadOnly(): boolean {
    return TopLevel.Flipper!.UI!.configuration.readOnly || this.flipper.isReadOnly();
  }

  isWriteAllowed(): boolean {
    return !this.isReadOnly();
  }

  reservedNameError(key: string): string {
    return `${rbInspect(key)} is reserved for Flipper's internal use.`;
  }

  bootstrapCss(): { src: string; hash: string } {
    return this.assetHash("/css/bootstrap.min.css");
  }

  bootstrapJs(): { src: string; hash: string } {
    return this.assetHash("/js/bootstrap.min.js");
  }

  popperJs(): { src: string; hash: string } {
    return this.assetHash("/js/popper.min.js");
  }

  assetHash(src: string): { src: string; hash: string } {
    const v = ENV["RACK_ENV"] === "development" ? Math.trunc(Date.now() / 1000) : VERSION;
    return {
      src: `${src}?v=${v}`,
      hash: Action.SOURCES[src],
    };
  }
}
