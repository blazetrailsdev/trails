import {
  AbstractController,
  ActionController,
  type Request as ActionDispatchRequest,
  Response as ActionDispatchResponse,
} from "@blazetrails/actionpack";
import {
  I18n,
  ToJsonWithActiveSupportEncoder,
  type ToJsonWithActiveSupportEncoderHost,
  camelize,
  constantize,
  downcaseFirst,
  include,
  isPresent,
  runLoadHooks,
  toXml,
  Tryable,
  upcaseFirst,
} from "@blazetrails/activesupport";
import { statusCode } from "@blazetrails/rack";
import { Trails } from "@blazetrails/trailties";
import { toYaml } from "@blazetrails/ruby-compat/psych/core-ext";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import {
  rtest,
  rbFSend,
  rbInspect,
  rbIvarGet,
  rbIvarSet,
  rbObjRespondTo,
  rbProcCall,
} from "@blazetrails/ruby-compat/object";
import { StoreLocation } from "./controllers/store-location.js";
import { Devise } from "./namespaces.js";

type Options = Record<string, unknown>;
type Env = Record<string, unknown>;
type RackApp = Parameters<typeof rbProcCall>[0];
type RackResponse = [number, Record<string, string>, unknown];
type ScopeClass = {
  authenticationKeys: string[] | Options;
  humanAttributeName(key: string): string;
  httpAuthenticatable: unknown;
};
type Warden = { message: unknown };
type Request = ActionDispatchRequest & {
  setHeader?(name: string, value: unknown): unknown;
  getHeader?(name: string): unknown;
};

const HASH_CONVERSIONS: Record<string, (hash: Options) => unknown> = {
  to_yaml: (hash) => toYaml({ ":error": hash.error }),
  to_json: (hash) =>
    ToJsonWithActiveSupportEncoder.toJSON.call(
      hash as unknown as ToJsonWithActiveSupportEncoderHost,
      {},
    ),
};

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface FailureApp {
  storeLocationFor(resourceOrScope: unknown, location: unknown): Promise<void>;
  extractPathFromLocation(location: string | null): string | null | undefined;
  redirectTo(options: unknown, responseOptions?: Options): Promise<unknown>;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class FailureApp extends ActionController.Metal {
  static {
    const defaultUrlOptions = Object.getOwnPropertyDescriptor(this, "defaultUrlOptions")!;
    include(this, ActionController.UrlFor);
    Object.defineProperty(this, "defaultUrlOptions", defaultUrlOptions);
    include(this, ActionController.Redirecting);

    include(this, Trails.application!.routes().urlHelpers());
    include(this, Trails.application!.routes().mountedHelpers());

    include(this, StoreLocation);

    include(this, AbstractController.Callbacks);
    (this as unknown as typeof ActionController.Base).aroundAction(
      (failureApp: unknown, action: () => Promise<void>) =>
        I18n.withLocale((failureApp as unknown as { i18nLocale(): string }).i18nLocale(), action),
    );
  }

  /** @internal */
  declare _urlOptions: Readonly<Options> | null;
  declare private _message?: unknown;
  declare private _scope?: string;
  declare private _scopeClass?: ScopeClass;
  declare private _requestFormat?: unknown;
  declare private _relativeUrlRoot?: string | null;

  /**
   * @inlinedFrom ActionController::UrlFor#initialize rails/v8.1.4.1/actionpack/lib/action_controller/metal/url_for.rb:32-35
   * @inlinedFrom ActionDispatch::Routing::UrlFor#initialize rails/v8.1.4.1/actionpack/lib/action_dispatch/routing/url_for.rb:111-114
   */
  constructor() {
    super();
    (this as Record<symbol, unknown>)[ActionController._routesIvar] = null;
    this._urlOptions = null;
  }

  get flash(): Request["flash"] {
    return this.request.flash;
  }

  static override call(env: Env): unknown {
    let respond = rbIvarGet(this, "respond");
    respond ??= rbIvarSet(this, "respond", this.action("respond"));
    return rbProcCall(respond, env);
  }

  static get defaultUrlOptions(): Options {
    const parent = constantize(Devise.parentController);
    return (Tryable.try(parent as object, "defaultUrlOptions") as Options | null | undefined) ?? {};
  }

  static set defaultUrlOptions(value: Options) {
    Object.defineProperty(this, "defaultUrlOptions", {
      value,
      writable: true,
      configurable: true,
      enumerable: true,
    });
  }

  async respond(): Promise<void> {
    if (this.isHttpAuth()) {
      await this.httpAuth();
    } else if (this.wardenOptions().recall != null && this.wardenOptions().recall !== false) {
      await this.recall();
    } else {
      await this.redirect();
    }
  }

  async httpAuth(): Promise<void> {
    this.status = 401;
    if (this.isHttpAuthHeader()) {
      this.headers.set(
        "WWW-Authenticate",
        `Basic realm=${rbInspect(Devise.httpAuthenticationRealm)}`,
      );
    }
    this.contentType = this.request.format().toString();
    await this.setResponseBody(this.httpAuthBody());
  }

  async recall(): Promise<void> {
    let headerInfo: Record<string, string>;
    if (this.isRelativeUrlRoot()) {
      const basePath = new Pathname(this.relativeUrlRoot()!);
      const fullPath = new Pathname(this.attemptedPath() as string);

      headerInfo = {
        SCRIPT_NAME: this.relativeUrlRoot()!,
        PATH_INFO: "/" + fullPath.relativePathFrom(basePath).toString(),
      };
    } else {
      headerInfo = { PATH_INFO: this.attemptedPath() as string };
    }

    for (const [var_, value] of Object.entries(headerInfo)) {
      const request = this.request as Request;
      if (rbObjRespondTo(request, "setHeader")) {
        request.setHeader(var_, value);
      } else {
        request.env[var_] = value;
      }
    }

    if (this.isFlashingFormat()) (await this.flash).now.set("alert", this.i18nMessage(":invalid"));
    const response = (await rbProcCall(
      this.recallApp(this.wardenOptions().recall as string),
      this.request.env,
    )) as RackResponse;
    const responder = Devise.responder as {
      redirectStatus: string | number;
      errorStatus: string | number;
    };
    const status =
      response[0] >= 300 && response[0] <= 399 ? responder.redirectStatus : responder.errorStatus;
    response[0] =
      (Tryable.try(ActionDispatchResponse, "rackStatusCode", status) as number | undefined) ??
      statusCode(status);
    this.response = response as Parameters<typeof this.setResponseBang>[0];
  }

  async redirect(): Promise<void> {
    await this.storeLocationBang();
    if (this.isFlashingFormat()) {
      const flash = await this.flash;
      if (rtest(flash.get("timedout")) && rtest(flash.get("alert"))) {
        flash.keep("timedout");
        flash.keep("alert");
      } else {
        flash.set("alert", this.i18nMessage());
      }
    }
    await this.redirectTo(await this.redirectUrl());
  }

  /** @internal */
  protected i18nOptions(options: Options): Options {
    return options;
  }

  /** @internal */
  protected i18nMessage(default_: unknown = null): string {
    const message = this.wardenMessage() ?? default_ ?? ":unauthenticated";

    if (typeof message === "string" && message.startsWith(":")) {
      let options: Options = {};
      options.resourceName = this.scope();
      options.scope = "devise.failure";
      options.default = [message];
      const authKeys = this.scopeClass().authenticationKeys;
      const humanKeys = (Array.isArray(authKeys) ? authKeys : Object.keys(authKeys)).map((key) => {
        const humanKey = this.scopeClass().humanAttributeName(key);
        return downcaseFirst(humanKey);
      });
      options.authentication_keys = humanKeys.join(
        I18n.t("support.array.words_connector") as string,
      );
      options = this.i18nOptions(options);

      const msg = I18n.t(`${this.scope()}.${message.slice(1)}`, options) as string;
      return msg.startsWith(humanKeys[0]) ? upcaseFirst(msg) : msg;
    } else {
      return String(message);
    }
  }

  /** @internal */
  protected i18nLocale(): unknown {
    return this.wardenOptions().locale;
  }

  /** @internal */
  protected async redirectUrl(): Promise<string> {
    if (this.wardenMessage() === ":timeout") {
      if (this.isFlashingFormat()) (await this.flash).set("timedout", true);

      const path = this.request.isGet()
        ? this.attemptedPath()
        : this.extractPathFromLocation(this.request.referrer);

      return (path as string | null | undefined) ?? this.scopeUrl();
    } else {
      return this.scopeUrl();
    }
  }

  /** @internal */
  protected route(scope: string): string {
    return camelize(`new_${scope}_session_url`, "lower");
  }

  /** @internal */
  protected scopeUrl(): string {
    const opts: Options = {};

    opts.scriptName = null;

    const route = this.route(this.scope());

    if (!this.isSkipFormat()) opts.format = this.requestFormat();

    const routerName = Devise.mappings[this.scope()].routerName ?? Devise.availableRouterName();
    const context = rbFSend(this, routerName) as object;

    if (this.isRelativeUrlRoot()) {
      opts.scriptName = this.relativeUrlRoot();
    }

    if (rbObjRespondTo(context, route)) {
      return rbFSend(context, route, opts) as string;
    } else if (rbObjRespondTo(this, "rootUrl")) {
      return (this as unknown as { rootUrl(opts: Options): string }).rootUrl(opts);
    } else {
      return "/";
    }
  }

  /** @internal */
  protected isSkipFormat(): boolean {
    return ["html", "*/*", "turbo_stream"].includes(String(this.requestFormat()).replace(/^:/, ""));
  }

  /** @internal */
  protected isHttpAuth(): boolean {
    if (this.request.isXhr()) {
      return Devise.httpAuthenticatableOnXhr;
    } else {
      return !(this.requestFormat() != null && this.isNavigationalFormat());
    }
  }

  /** @internal */
  protected isHttpAuthHeader(): boolean {
    return !!this.scopeClass().httpAuthenticatable && !this.request.isXhr();
  }

  /** @internal */
  protected httpAuthBody(): string {
    if (this.requestFormat() == null) return this.i18nMessage();
    const method = `to_${String(this.requestFormat()).replace(/^:/, "")}`;
    if (method === "to_xml") {
      return toXml({ error: this.i18nMessage() }, { root: "errors" });
    } else if (Object.hasOwn(HASH_CONVERSIONS, method)) {
      return HASH_CONVERSIONS[method]({ error: this.i18nMessage() }) as string;
    } else {
      return this.i18nMessage();
    }
  }

  /** @internal */
  protected recallApp(app: string): RackApp {
    const [controller, action] = app.split("#");
    const controllerName = camelize(controller);
    const controllerKlass = constantize(
      `${controllerName}Controller`,
    ) as typeof ActionController.Metal;
    return controllerKlass.action(action) as RackApp;
  }

  /** @internal */
  protected warden(): Warden {
    const request = this.request as Request;
    return (
      rbObjRespondTo(request, "getHeader") ? request.getHeader("warden") : request.env["warden"]
    ) as Warden;
  }

  /** @internal */
  protected wardenOptions(): Options {
    const request = this.request as Request;
    return (
      rbObjRespondTo(request, "getHeader")
        ? request.getHeader("warden.options")
        : request.env["warden.options"]
    ) as Options;
  }

  /** @internal */
  protected wardenMessage(): unknown {
    return (this._message ??= this.warden().message ?? this.wardenOptions().message);
  }

  /** @internal */
  protected scope(): string {
    return (this._scope ??=
      (this.wardenOptions().scope as string | undefined) ?? (Devise.defaultScope as string));
  }

  /** @internal */
  protected scopeClass(): ScopeClass {
    return (this._scopeClass ??= Devise.mappings[this.scope()].to as unknown as ScopeClass);
  }

  /** @internal */
  protected attemptedPath(): unknown {
    return this.wardenOptions().attemptedPath;
  }

  /** @internal */
  protected async storeLocationBang(): Promise<void> {
    if (this.request.isGet() && !this.isHttpAuth()) {
      await this.storeLocationFor(this.scope(), this.attemptedPath());
    }
  }

  /** @internal */
  protected isNavigationalFormat(): boolean {
    return Devise.navigationalFormats.includes(this.requestFormat() as string);
  }

  /** @internal */
  protected isFlashingFormat(): boolean {
    return rbObjRespondTo(this.request, "flash") && this.isNavigationalFormat();
  }

  /** @internal */
  protected requestFormat(): unknown {
    return (this._requestFormat ??= Tryable.try(this.request.format() as object, "ref"));
  }

  /** @internal */
  protected relativeUrlRoot(): string | null {
    if (this._relativeUrlRoot == null) {
      const config = Trails.application!.config as object;

      this._relativeUrlRoot = ((Tryable.try(config, "relativeUrlRoot") as
        | string
        | null
        | undefined) ??
        Tryable.try(
          (config as { actionController: object }).actionController,
          "relativeUrlRoot",
        )) as string | null;
    }
    return this._relativeUrlRoot;
  }

  /** @internal */
  protected isRelativeUrlRoot(): boolean {
    return isPresent(this.relativeUrlRoot());
  }

  static {
    runLoadHooks("devise_failure_app", this);
  }
}

Devise.FailureApp = FailureApp;
