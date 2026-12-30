import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import type { ActionController } from "@blazetrails/actionpack";
import { Concern, exceptBang, extend, isPlainObject, isPresent } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { slice } from "@blazetrails/ruby-compat/hash";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { Utils } from "@blazetrails/rack";
import type { PropBlock } from "./base-prop.js";
import { Configuration, type ConfigurationOptions } from "./configuration.js";
import { Current } from "./current.js";
import { Devtools } from "./devtools.js";
import { SourceLocator } from "./devtools/source-locator.js";
import { Helper } from "./helper.js";
import { MetaTagBuilder, type MetaTags } from "./meta-tag-builder.js";
import type { InertiaRenderOptions } from "./page-props.js";
import { InertiaRails } from "./namespaces.js";
import {
  Precognition,
  PrecognitionResponse,
  precognitionBang,
  type Errors,
} from "./precognition.js";
import { XsrfCookieRefreshPolicy } from "./xsrf-cookie-refresh-policy.js";

type Props = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CallbackCondition = string | string[] | ((...args: any[]) => unknown);

export interface ShareOptions {
  if?: CallbackCondition;
  unless?: CallbackCondition;
  only?: string | string[];
  except?: string | string[];
}

export interface InertiaRedirectOptions {
  errors?: unknown;
  clearHistory?: boolean;
  preserveFragment?: boolean;
  fullPage?: boolean;
}

type Shared = Props | PropBlock;
type RedirectOptions = Record<string, unknown> & { inertia?: InertiaRedirectOptions };
type Base = InstanceType<typeof ActionController.Base>;

export interface ControllerHost extends Omit<Base, "constructor"> {
  constructor: ControllerClassHost;
  /** @internal */
  _inertiaShared?: Shared[];
  /** @internal */
  _inertiaInstanceProps?: boolean;
  /** @internal */
  _inertiaSkipProps?: string[];
  /** @internal */
  _inertiaMeta?: MetaTagBuilder;
  forgeryProtectionVerificationStrategy?: unknown;
}

interface ControllerInstance extends Omit<ControllerHost, "cookies"> {
  cookies(): { set(name: string, value: unknown): void };
  isProtectAgainstForgery(): boolean;
  formAuthenticityToken(): Promise<string>;
  isForgeryProtectionHeaderOnly(): boolean;
  renderPrecognition(errors: Errors): Promise<void>;
  inertiaConditionalGetVariant(): unknown;
  validateFullPageRedirectStatusBang(responseOptions: RedirectOptions): void;
  captureInertiaSessionOptions(options: RedirectOptions): void | Promise<void>;
  convertRedirectToLocationResponseBang(): void | Promise<void>;
}

interface ControllerClassHost extends Omit<typeof ActionController.Base, "prototype"> {
  _inertiaConfig?: Configuration;
  _inertiaConfigurationMemo?: Configuration;
  _inertiaConfiguration(): Configuration;
}

const SHARE_OPTIONS = ["if", "unless", "only", "except"] as const;

export const ClassMethods = {
  inertiaShare(
    this: ControllerClassHost,
    hash: Props | (Props & ShareOptions) | PropBlock | null = null,
    props?: ShareOptions | PropBlock,
    block: PropBlock | null = null,
  ): void {
    if (typeof hash === "function") [hash, props, block] = [null, {}, hash];
    if (typeof props === "function") [props, block] = [undefined, props];
    if (props === undefined) [hash, props] = [null, hash ?? {}];

    const options = slice(props as Props, ...SHARE_OPTIONS);
    const data: Props = hash ?? exceptBang({ ...(props as Props) }, ...SHARE_OPTIONS);
    const source = SourceLocator.callerSource();

    this.beforeAction(function (this: ControllerHost) {
      this._inertiaShared ??= [];
      if (Object.keys(data).length > 0) {
        this._inertiaShared.push(Object.freeze(data));
        Devtools.recorder(this.request)?.shareDeclared(data, source);
      }
      if (block) this._inertiaShared.push(block);
    }, options as never);
  },

  inertiaConfig(this: ControllerClassHost, attrs: ConfigurationOptions): Configuration {
    const config = new Configuration(attrs);

    if (Object.hasOwn(this, "_inertiaConfig")) {
      return this._inertiaConfig!.mergeBang(config);
    } else {
      return (this._inertiaConfig = config);
    }
  },

  useInertiaInstanceProps(this: ControllerClassHost): void {
    this.beforeAction(function (this: ControllerHost) {
      this._inertiaInstanceProps = true;
      this._inertiaSkipProps = [
        ...Object.keys(this.viewAssigns()),
        "_inertiaSkipProps",
        "_inertiaShared",
      ];
    });
  },

  _inertiaConfiguration(this: ControllerClassHost): Configuration {
    if (!Object.hasOwn(this, "_inertiaConfigurationMemo")) {
      const superclass = Object.getPrototypeOf(this) as Partial<ControllerClassHost>;
      const config = superclass._inertiaConfiguration?.() ?? InertiaRails.configuration();
      this._inertiaConfigurationMemo =
        (Object.hasOwn(this, "_inertiaConfig") ? this._inertiaConfig : null)?.withDefaults(
          config,
        ) ?? config;
    }
    return this._inertiaConfigurationMemo!;
  },
};

export const Controller = {
  ClassMethods,

  inertiaShare(
    this: ControllerHost,
    props: Props | PropBlock = {},
    block: PropBlock | null = null,
  ): void {
    if (typeof props === "function") [props, block] = [{}, props];
    this._inertiaShared ??= [];
    if (Object.keys(props).length > 0) {
      this._inertiaShared.push(Object.freeze(props));
      Devtools.recorder(this.request)?.shareDeclared(props, SourceLocator.callerSource());
    }
    if (block) this._inertiaShared.push(block);
  },

  defaultRender(this: ControllerInstance): unknown {
    if (rtest(this.inertiaConfiguration().defaultRender)) {
      return this.render({ inertia: true });
    } else {
      return rbCallSuper(this, Controller.defaultRender);
    }
  },

  redirectTo(
    this: ControllerInstance,
    options: unknown = {},
    responseOptions: RedirectOptions = {},
  ): unknown {
    const fullPage = responseOptions.inertia?.fullPage;
    if (fullPage) this.validateFullPageRedirectStatusBang(responseOptions);
    const captured = this.captureInertiaSessionOptions(responseOptions);
    const result =
      captured instanceof Promise
        ? captured.then(() => rbCallSuper(this, Controller.redirectTo, options, responseOptions))
        : rbCallSuper(this, Controller.redirectTo, options, responseOptions);
    if (fullPage && this.request.isInertia()) {
      if (result instanceof Promise) {
        return result.then(async (result: unknown) => {
          await this.convertRedirectToLocationResponseBang();
          return result;
        });
      }
      const converted = this.convertRedirectToLocationResponseBang();
      if (converted instanceof Promise) return converted.then(() => result);
    }
    return result;
  },

  inertiaMeta(this: ControllerInstance): MetaTagBuilder {
    return (this._inertiaMeta ??= new MetaTagBuilder());
  },

  /** @internal */
  precognitionBang(this: ControllerInstance, modelOrErrors: unknown): Promise<false> {
    return precognitionBang(modelOrErrors);
  },

  /** @internal */
  async precognition(this: ControllerInstance, modelOrErrors: unknown): Promise<true | null> {
    const errors = await Precognition.validate(modelOrErrors);
    if (errors == null) return null;

    await this.renderPrecognition(errors);
    return true;
  },

  /** @internal */
  async renderPrecognition(this: ControllerInstance, errors: Errors): Promise<void> {
    this.response.headers.set("Precognition", "true");

    if (isEmpty(errors)) {
      this.response.headers.set("Precognition-Success", "true");
      await this.head(":no_content");
    } else {
      await this.render({ json: { errors }, status: ":unprocessable_entity" });
    }
  },

  /** @internal */
  inertiaViewAssigns(this: ControllerInstance): Props {
    if (!this._inertiaInstanceProps) return {};

    return exceptBang({ ...this.viewAssigns() }, ...this._inertiaSkipProps!);
  },

  /** @internal */
  isForgeryProtectionHeaderOnly(this: ControllerInstance): boolean {
    return (
      rbObjRespondTo(this, "forgeryProtectionVerificationStrategy") &&
      this.forgeryProtectionVerificationStrategy === "header_only"
    );
  },

  /** @internal */
  inertiaConditionalGetVariant(this: ControllerInstance): string[] | null {
    if (!this.request.isInertia()) return null;

    return Object.entries(this.request.env)
      .filter(([key]) => key.startsWith("HTTP_X_INERTIA"))
      .map(([key, value]) => `${key}=${String(value)}`)
      .sort();
  },

  /** @internal */
  _normalizeOptions(this: ControllerInstance, options: Record<string, unknown>): unknown {
    if (Object.hasOwn(options, "inertia") && Object.hasOwn(options, "layout")) {
      options._inertiaLayout = options.layout;
    }
    return rbCallSuper(this, Controller._normalizeOptions, options);
  },

  /** @internal */
  inertiaConfiguration(this: ControllerInstance): Configuration {
    return this.constructor._inertiaConfiguration().bindController(this as never);
  },

  /** @internal */
  async inertiaSharedData(this: ControllerInstance): Promise<Props> {
    let initialData: Props;
    const inertiaErrors = await this.session.get("inertia_errors");
    if (isPresent(inertiaErrors)) {
      initialData = { errors: inertiaErrors };
    } else if (rtest(this.inertiaConfiguration().alwaysIncludeErrorsHash)) {
      initialData = { errors: {} };
    } else {
      if (this.inertiaConfiguration().alwaysIncludeErrorsHash == null) {
        InertiaRails.deprecator().warn(
          "To comply with the Inertia protocol, an empty errors hash `{errors: {}}` " +
            "will be included to all responses by default starting with InertiaRails 4.0. " +
            "To opt-in now, set `config.always_include_errors_hash = true`. " +
            "To disable this warning, set it to `false`.",
        );
      }

      initialData = {};
    }

    const recorder = Devtools.recorder(this.request);

    let data = initialData;
    for (const sharedData of this._inertiaShared ?? []) {
      const result = (await (typeof sharedData === "function"
        ? sharedData.call(this, this)
        : sharedData)) as Props | null;
      await recorder?.shareResolved(sharedData, result);
      if (rtest(result)) data = { ...data, ...result };
    }
    return data;
  },

  /** @internal */
  async inertiaLocation(this: ControllerInstance, url: string): Promise<void> {
    if (this.request.isInertia()) {
      this.headers.set("X-Inertia-Location", url);
      await this.head(":conflict");
    } else {
      await this.redirectTo(url, { allowOtherHost: true });
    }
  },

  /** @internal */
  async inertiaCollectFlashData(this: ControllerInstance): Promise<Props> {
    const flashData = (await this.flash).toHash();
    const allowedKeys = this.inertiaConfiguration().flashKeys as readonly string[] | null;

    const result: Props = rtest(allowedKeys) ? slice(flashData, ...allowedKeys) : {};
    if (isPlainObject(flashData.inertia)) Object.assign(result, flashData.inertia);
    return result;
  },

  /** @internal */
  captureInertiaSessionOptions(
    this: ControllerInstance,
    options: RedirectOptions,
  ): void | Promise<void> {
    const inertia = options.inertia;
    if (!rtest(inertia)) return;
    if (!rtest(inertia.errors) && !inertia.clearHistory && !inertia.preserveFragment) return;

    return (async () => {
      const inertiaErrors = inertia.errors;
      if (rtest(inertiaErrors)) {
        if (isPlainObject(inertiaErrors)) {
          await this.session.set("inertia_errors", inertiaErrors);
        } else if (rbObjRespondTo(inertiaErrors, "toHash")) {
          await this.session.set("inertia_errors", (inertiaErrors as { toHash(): Props }).toHash());
        } else {
          InertiaRails.deprecator().warn(
            "Object passed to `inertia: { errors: ... }` must respond to `to_hash`. Pass a hash-like object instead.",
          );
          await this.session.set("inertia_errors", inertiaErrors);
        }
      }

      if (inertia.clearHistory) {
        await this.session.set("inertia_clear_history", inertia.clearHistory);
      }
      if (inertia.preserveFragment) await this.session.set("inertia_preserve_fragment", true);
    })();
  },

  /** @internal */
  validateFullPageRedirectStatusBang(
    this: ControllerInstance,
    responseOptions: RedirectOptions,
  ): void {
    const status = Utils.statusCode(
      (Object.hasOwn(responseOptions, "status") ? responseOptions.status : ":found") as
        string | number,
    );
    if ([301, 302, 303].includes(status)) return;

    throw new ArgumentError(
      `\`inertia: { full_page: true }\` requires a 301, 302, or 303 redirect (got ${status}): ` +
        "a full page visit always issues a GET, so it cannot preserve the HTTP method.",
    );
  },

  /** @internal */
  convertRedirectToLocationResponseBang(this: ControllerInstance): void | Promise<void> {
    this.headers.set("X-Inertia-Location", this.headers.delete("Location") as string);
    this.status = 409;
    return this.setResponseBody("");
  },
};

extend(Controller, Concern);
Concern.included.call(Controller, null, function (this: ControllerClassHost) {
  (this as unknown as typeof ActionController.Base).helper(Helper);

  this.beforeAction(function (this: ControllerInstance) {
    Current.request = this.request;
  });

  this.etag(function (this: ControllerInstance) {
    return this.inertiaConditionalGetVariant();
  } as never);

  this.afterAction(async function (this: ControllerInstance) {
    if (!this.isProtectAgainstForgery()) return;
    const format = this.request.format as () => { isHtml(): boolean } | null;
    if (!(format.call(this.request)?.isHtml() || this.request.isXhr())) return;
    if (this.isForgeryProtectionHeaderOnly()) return;
    if (await XsrfCookieRefreshPolicy.isSkip(this as never)) return;

    this.cookies().set("XSRF-TOKEN", await this.formAuthenticityToken());
  });

  this.rescueFrom(
    PrecognitionResponse,
    function (this: ControllerInstance, e: PrecognitionResponse) {
      return this.renderPrecognition(e.errors);
    },
  );
});

declare module "@blazetrails/actionpack" {
  interface RedirectToResponseOptions {
    inertia?: InertiaRedirectOptions;
  }
  interface RenderOptions {
    viewData?: Record<string, unknown>;
    encryptHistory?: unknown;
    clearHistory?: unknown;
    preserveFragment?: unknown;
    preserveBigIntegers?: unknown;
    ssrCache?: unknown;
    deepMerge?: unknown;
    meta?: MetaTags;
  }
  interface RenderExtensions<I> {
    inertia: InertiaRenderOptions<I>;
  }
  namespace ActionController {
    interface Base {
      inertiaShare(props?: Props | PropBlock, block?: PropBlock | null): void;
      inertiaMeta(): MetaTagBuilder;
      /** @internal */
      precognitionBang(modelOrErrors: unknown): Promise<false>;
      /** @internal */
      precognition(modelOrErrors: unknown): Promise<true | null>;
      /** @internal */
      inertiaLocation(url: string): Promise<void>;
      /** @internal */
      inertiaConfiguration(): Configuration;
      /** @internal */
      inertiaViewAssigns(): Record<string, unknown>;
      /** @internal */
      inertiaSharedData(): Promise<Record<string, unknown>>;
      /** @internal */
      inertiaCollectFlashData(): Promise<Record<string, unknown>>;
    }
    namespace Base {
      let inertiaShare: OmitThisParameter<(typeof ClassMethods)["inertiaShare"]>;
      let inertiaConfig: OmitThisParameter<(typeof ClassMethods)["inertiaConfig"]>;
      let useInertiaInstanceProps: OmitThisParameter<
        (typeof ClassMethods)["useInertiaInstanceProps"]
      >;
      /** @internal */
      let _inertiaConfiguration: OmitThisParameter<(typeof ClassMethods)["_inertiaConfiguration"]>;
    }
  }
}
