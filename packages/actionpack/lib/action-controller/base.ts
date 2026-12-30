import {
  SafeBuffer,
  include,
  type CacheStore,
  type CacheOptions,
  type Configuration,
  type Included,
  type Rescuable,
  runLoadHooks,
  TopLevel,
} from "@blazetrails/activesupport";
import type { Callbacks as ASCallbacks, Extended } from "@blazetrails/activesupport";
import type { StatusSymbol } from "@blazetrails/rack";
import type { TemplateLocals, TemplateRegistry } from "@blazetrails/actionview";
import type { ToModel } from "../action-dispatch/routing/polymorphic-routes.js";
import { isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { constGet } from "@blazetrails/ruby-compat/variable";
import "./structured-event-subscriber.js";
import { ActionController } from "../namespaces.js";
import { Metal } from "./metal.js";
import type { CookieJar } from "../action-dispatch/middleware/cookies.js";
import type { FlashHash } from "../action-dispatch/middleware/flash.js";
import {
  RequestForgeryProtection,
  type CsrfRequest,
  type protectFromForgery,
  type skipForgeryProtection,
  type RequestForgeryProtectionHost,
} from "./metal/request-forgery-protection.js";
import type { MimeType } from "../action-dispatch/http/mime-type.js";
import { MimeResponds, type respondTo } from "./metal/mime-responds.js";
import type { head } from "./metal/head.js";
import {
  ConditionalGet,
  type ClassMethods as ConditionalGetClassMethods,
  type Etagger,
  type combineEtags,
  type expiresIn,
  type expiresNow,
  type freshWhen,
  type httpCacheForever,
  type isStale,
  type noStore,
  type mustUnderstand,
} from "./metal/conditional-get.js";
import { EtagWithTemplateDigest } from "./metal/etag-with-template-digest.js";
import { EtagWithFlash } from "./metal/etag-with-flash.js";
import { DefaultHeaders } from "./metal/default-headers.js";
import { ParameterEncoding, type ParameterEncodingHost } from "./metal/parameter-encoding.js";
import {
  type addFlashTypes,
  Flash,
  type RedirectToResponseOptionsAndFlash,
} from "./metal/flash.js";
import type {
  _computeRedirectToLocation,
  redirectBackOrTo,
  urlFrom,
  RedirectToOptions,
} from "./metal/redirecting.js";
import {
  Callbacks,
  type beforeAction,
  type prependBeforeAction,
  type skipBeforeAction,
  type appendBeforeAction,
  type afterAction,
  type prependAfterAction,
  type skipAfterAction,
  type appendAfterAction,
  type aroundAction,
  type prependAroundAction,
  type skipAroundAction,
  type appendAroundAction,
} from "../abstract-controller/callbacks.js";
import { Rescue } from "./metal/rescue.js";
import { ImplicitRender, type defaultRender } from "./metal/implicit-render.js";
import type {
  ActionCallback,
  AroundCallback,
  CallbackOptions,
} from "../abstract-controller/callbacks.js";
import {
  Layouts,
  type LayoutOption,
  type LookupContext,
  type detailsForLookup,
  type isAnyTemplates,
  type templateExists,
  type _defaultLayout,
  type _impliedLayoutName,
  type _isConditionalLayout,
  type _isIncludeLayout,
  type _layoutForOption,
  type _normalizeLayout,
  type _processRenderTemplateOptions,
  type renderedFormat,
  type _writeLayoutMethod,
  type layout,
} from "@blazetrails/actionview";
import {
  Base as ActionViewBase,
  type _processFormat,
  buildViewContextClass,
  isInheritViewContextClass,
  viewContext,
  viewContextClass,
  viewRenderer,
} from "@blazetrails/actionview";
import { Streaming, type _renderTemplate } from "./metal/streaming.js";
import type {
  PathSet,
  ViewPathsInput,
  ViewContextHost,
  ViewContextRoutes,
} from "@blazetrails/actionview";
import {
  AllowBrowser,
  type ClassMethods as AllowBrowserClassMethods,
} from "./metal/allow-browser.js";
import {
  PermissionsPolicy,
  type ClassMethods as PermissionsPolicyClassMethods,
} from "./metal/permissions-policy.js";
import {
  RateLimiting,
  type ClassMethods as RateLimitingClassMethods,
} from "./metal/rate-limiting.js";
import { Logging, type logAt } from "./metal/logging.js";
import type { LoggerHost } from "../abstract-controller/logger.js";
import { AssetPaths } from "../abstract-controller/asset-paths.js";
import { Instrumentation, type logProcessAction } from "./metal/instrumentation.js";
import { Redirecting, type ActionOnRedirect } from "./metal/redirecting.js";
import {
  ContentSecurityPolicy,
  type contentSecurityPolicy,
  type contentSecurityPolicyNonce,
  type contentSecurityPolicyReportOnly,
  type currentContentSecurityPolicy,
  type isContentSecurityPolicy,
} from "./metal/content-security-policy.js";
import {
  type HelperMethodsModule,
  type Resolution,
  type HelpersClass,
} from "../abstract-controller/helpers.js";
import { Helpers, type helperAttr, type modulesForHelpers } from "./metal/helpers.js";
import { FormBuilder, type defaultFormBuilder } from "./form-builder.js";
import { Caching, type instrumentPayload, type instrumentName } from "./caching.js";
import {
  type CachingClassMethods,
  type CachingHost,
  type LookupStoreArgument,
  type viewCacheDependencies,
  type viewCacheDependency,
} from "../abstract-controller/caching.js";
import type {
  combinedFragmentCacheKey,
  expireFragment,
  fragmentCacheKey,
  fragmentExist,
  readFragment,
  writeFragment,
} from "../abstract-controller/caching/fragments.js";
import { HttpAuthentication } from "./metal/http-authentication.js";
import {
  DataStreaming,
  type SendDataOptions,
  type SendFileOptions,
  type sendFileHeadersBang,
} from "./metal/data-streaming.js";
import {
  Options as ParamsWrapperOptions,
  ParamsWrapper,
  type _setWrapperOptions,
  type wrapParameters,
} from "./metal/params-wrapper.js";
import {
  _setHtmlContentType,
  _setRenderedContentType,
  _setVaryHeader,
  _processVariant,
  Rendering,
} from "./metal/rendering.js";
import type { Renderer, RendererController } from "./renderer.js";
import { Renderers, _renderToBodyWithRenderer } from "./metal/renderers.js";
import { UrlFor } from "./metal/url-for.js";
import { _routesIvar, type UrlForOptions } from "../action-dispatch/routing/url-for.js";
import type {
  PolymorphicArg,
  PolymorphicOptions,
} from "../action-dispatch/routing/polymorphic-routes.js";
import { Cookies } from "./metal/cookies.js";
import {
  Parameters as StrongParameters,
  StrongParameters as StrongParametersModule,
} from "./metal/strong-parameters.js";
import {
  DEFAULT_PROTECTED_INSTANCE_VARIABLES,
  DoubleRenderError,
  Rendering as AbstractControllerRendering,
  _normalizeRender,
} from "../abstract-controller/rendering.js";
import {
  Translation,
  type l,
  type localize,
  type t,
  type translate,
} from "../abstract-controller/translation.js";

export { type ActionCallback, type AroundCallback, type CallbackOptions };

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface BaseHelpers {}

export interface RenderOptions<J = unknown> {
  json?: J;
  js?: unknown;
  xml?: unknown;
  plain?: string | number | boolean | null | object;
  html?: string | SafeBuffer | boolean | null;
  body?: string | Uint8Array | boolean | null;
  action?: string;
  template?: string;
  file?: string | { toPath(): string };
  inline?: string;
  assigns?: Record<string, unknown>;
  type?: string;
  renderable?: { renderIn(...args: never[]): unknown };
  partial?: string;
  locals?: Record<string, unknown>;
  object?: unknown;
  collection?: readonly unknown[];
  as?: string;
  spacerTemplate?: string;
  cached?: boolean | { call(item: unknown): unknown }["call"];
  callback?: string;
  status?: number | StatusSymbol | `:${StatusSymbol}` | `${number}` | `${number} ${string}`;
  contentType?: string | MimeType;
  location?: UrlForOptions;
  layout?:
    | boolean
    | string
    | null
    | {
        call(
          lookupContext: LookupContext,
          formats: readonly string[],
          keys: readonly string[],
        ): unknown;
      }["call"];
  prefixes?: string[];
  formats?: string | string[];
  variants?: string | string[];
  handlers?: string | string[];
  locale?: string | string[];
  stream?: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface RenderExtensions<I> {}

type RenderExtension<I> = [keyof RenderExtensions<I>] extends [never]
  ? unknown
  : RenderExtensions<I>[keyof RenderExtensions<I>];

export type RenderJson<J> = J extends { records(): Promise<(infer M)[]> }
  ? RenderJson<M>[]
  : J extends { serializableHash(...args: never[]): infer H }
    ? Awaited<H>
    : J;

type RenderOptionsFor<P extends string, J, I> = RenderExtension<I> &
  Omit<RenderOptions, "partial" | "locals" | "json"> & {
    json?: J;
    partial?: P | true | object;
  } & (P extends keyof TemplateRegistry
    ? // eslint-disable-next-line @typescript-eslint/no-empty-object-type
      {} extends TemplateLocals<TemplateRegistry[P]>
      ? { locals?: TemplateLocals<TemplateRegistry[P]> }
      : { locals: TemplateLocals<TemplateRegistry[P]> }
    : { locals?: Record<string, unknown> | StrongParameters });

type RenderArgs<P extends string, J = unknown, I = unknown> =
  | []
  | [RenderOptionsFor<P, J, I> | StrongParameters]
  | [
      string | ToModel | { toPartialPath(): string } | NonNullable<RenderOptions["renderable"]>,
      RenderOptionsFor<P, J, I>?,
    ];

export const PROTECTED_IVARS: readonly string[] = [
  ...DEFAULT_PROTECTED_INSTANCE_VARIABLES,
  "_params",
  "_response",
  "_request",
  "_config",
  "_urlOptions",
  "_actionHasLayout",
  "_viewContextClass",
  "_viewRenderer",
  "_lookupContext",
  "_routes",
  "_viewRuntime",
  "_dbRuntime",
  "_helperProxy",
  "_markedForSameOriginVerification",
  "_renderedFormat",
];

declare class RequestForgeryProtectionPrivate {
  /** @internal */
  protected verifyAuthenticityToken(): void;
  /** @internal */
  protected verifySameOriginRequest(): void;
  /** @internal */
  protected formAuthenticityToken(options?: {
    formOptions?: { action?: string; method?: string };
  }): Promise<string>;
  /** @internal */
  protected isProtectAgainstForgery(): boolean;
}

declare class CachingPrivate {
  protected cache<T>(key: unknown, options: CacheOptions, block: () => T): Promise<T>;
  protected cache<T>(key: unknown, block: () => T): Promise<T>;
}

export interface Base
  extends
    Included<typeof HttpAuthentication.Basic.ControllerMethods>,
    Included<typeof HttpAuthentication.Digest.ControllerMethods>,
    Included<typeof HttpAuthentication.Token.ControllerMethods>,
    Pick<CachingHost, "setCacheStore">,
    RequestForgeryProtectionPrivate,
    CachingPrivate {
  render<P extends string = string, J = unknown, const I = unknown>(
    ...args: RenderArgs<P, J, I>
  ): void | Promise<void>;
  renderToString<P extends string = string, J = unknown, const I = unknown>(
    ...args: RenderArgs<P, J, I>
  ): string | Promise<string>;
  /** @internal */
  renderToBody(options?: Record<string, unknown>): unknown;
  get params(): StrongParameters;
  set params(value: StrongParameters | Record<string, unknown>);
  viewRuntime: number | null;
  config(): Configuration & Pick<CachingClassMethods, "performCaching">;
  get cacheStore(): CacheStore | null;
  set cacheStore(store: LookupStoreArgument);
  get formats(): ReadonlyArray<string | symbol>;
  set formats(values: ReadonlyArray<string | symbol> | null);
  viewAssigns(): Record<string, unknown>;
  isActionHasLayout(): boolean;
  urlOptions(): Record<string, unknown>;
  isShowDetailedExceptions(): boolean;
  /** @internal */
  appendInfoToPayload(payload: Record<string, unknown>): void;
  /** @internal */
  cleanupViewRuntime<T>(block: () => T): T;
  /** @internal */
  haltedCallbackHook(filter: unknown, _: unknown): void;
  get defaultUrlOptions(): Record<string, unknown>;
  set defaultUrlOptions(value: Record<string, unknown>);
  helpers(): ActionViewBase;
  urlFor(options?: UrlForOptions): string;
  fullUrlFor(options?: UrlForOptions): string;
  routeFor(name: string, ...args: unknown[]): string;
  polymorphicUrl(recordOrHashOrArray: PolymorphicArg, options?: PolymorphicOptions): string;
  polymorphicPath(recordOrHashOrArray: PolymorphicArg, options?: PolymorphicOptions): string;
  redirectTo<FlashType extends string = never>(
    options?: RedirectToOptions<this>,
    responseOptionsAndFlash?: RedirectToResponseOptionsAndFlash<FlashType>,
  ): number | Promise<number>;
  redirectBack(
    options: Record<"fallbackLocation", RedirectToOptions<this>> & {
      allowOtherHost?: boolean;
    } & Record<string, unknown>,
  ): number | Promise<number>;
  redirectBackOrTo(
    fallbackLocation: RedirectToOptions<this>,
    options?: Parameters<typeof redirectBackOrTo>[1],
  ): number | Promise<number>;
  urlFrom: OmitThisParameter<typeof urlFrom>;
  _computeRedirectToLocation: typeof _computeRedirectToLocation;
  allowForgeryProtection: boolean;
  csrfTokenStorageStrategy: RequestForgeryProtectionHost["csrfTokenStorageStrategy"];
  resetCsrfToken(request: CsrfRequest): Promise<void>;
  commitCsrfToken(request: CsrfRequest): Promise<void>;
  /** @internal */
  _normalizeArgs(action?: unknown, options?: Record<string, unknown>): Record<string, unknown>;
  /** @internal */
  _normalizeOptions(options: Record<string, unknown>): Record<string, unknown>;
  /** @internal */
  _processOptions(options: Record<string, unknown>): unknown;
  /** @internal */
  cookies(): CookieJar;
  sendFile(path: string, options?: SendFileOptions): void;
  sendData(data: string | Uint8Array, options?: SendDataOptions): void | Promise<void>;
  /** @internal */
  _prefixes(): string[];
}

export class Base extends Metal {
  static {
    this.abstractBang();
  }

  declare readonly flash: Promise<FlashHash>;
  declare static addFlashTypes: typeof addFlashTypes;

  declare static defineCallbacks: Extended<typeof ASCallbacks.ClassMethods>["defineCallbacks"];
  declare static setCallback: Extended<typeof ASCallbacks.ClassMethods>["setCallback"];
  declare static skipCallback: Extended<typeof ASCallbacks.ClassMethods>["skipCallback"];
  declare static raiseOnMissingCallbackActions: boolean;
  declare static enableFragmentCacheLogging: boolean;
  declare static beforeAction: typeof beforeAction;
  declare static prependBeforeAction: typeof prependBeforeAction;
  declare static skipBeforeAction: typeof skipBeforeAction;
  declare static appendBeforeAction: typeof appendBeforeAction;
  declare static afterAction: typeof afterAction;
  declare static prependAfterAction: typeof prependAfterAction;
  declare static skipAfterAction: typeof skipAfterAction;
  declare static appendAfterAction: typeof appendAfterAction;
  declare static aroundAction: typeof aroundAction;
  declare static prependAroundAction: typeof prependAroundAction;
  declare static skipAroundAction: typeof skipAroundAction;
  declare static appendAroundAction: typeof appendAroundAction;

  /** @internal */
  declare static _viewPaths: {
    (): PathSet;
    (paths: PathSet): void;
  };
  /** @internal */
  declare static _prefixes: () => string[];
  /** @internal */
  declare static _buildViewPaths: (paths: ViewPathsInput) => PathSet;
  /** @internal */
  declare static localPrefixes: () => string[];
  declare static appendViewPath: (path: ViewPathsInput) => void;
  declare static prependViewPath: (path: ViewPathsInput) => void;
  declare static viewPaths: {
    (): PathSet;
    (paths: ViewPathsInput): void;
  };

  declare static layout: <T>(
    this: { prototype: T },
    layout: LayoutOption<T>,
    conditions?: Record<string, string | string[]>,
  ) => void;
  /** @internal */
  declare static _writeLayoutMethod: OmitThisParameter<typeof _writeLayoutMethod>;
  /** @internal */
  declare static _impliedLayoutName: OmitThisParameter<typeof _impliedLayoutName>;
  /** @internal */
  declare static _layout: Parameters<typeof layout>[0];
  /** @internal */
  declare static _layoutConditions: Record<string, string[]>;
  declare static _flashTypes: string[];

  /** @internal */
  static _routes: (ViewContextRoutes & NonNullable<RendererController["_routes"]>) | null = null;

  declare static etaggers: Etagger[];
  declare static isEtaggers: boolean;
  declare etaggers: Etagger[];
  declare isEtaggers: boolean;
  declare static etagWithTemplateDigest: boolean;
  declare static isEtagWithTemplateDigest: boolean;
  declare etagWithTemplateDigest: boolean;
  declare isEtagWithTemplateDigest: boolean;
  declare static etag: OmitThisParameter<(typeof ConditionalGetClassMethods)["etag"]>;

  declare static helpersPath: string | string[];
  declare static isHelpersPath: boolean;
  declare static includeAllHelpers: boolean;
  declare static raiseOnOpenRedirects: boolean;
  declare static actionOnOpenRedirect: ActionOnRedirect;
  declare static actionOnPathRelativeRedirect: ActionOnRedirect;
  declare static allowedRedirectHosts: string[] | null;
  declare static isIncludeAllHelpers: boolean;

  /** @internal */
  declare static _helpers: HelperMethodsModule & BaseHelpers;
  /** @internal */
  declare readonly _helpers: HelperMethodsModule & BaseHelpers;
  /** @internal */
  declare static _helperMethods: string[];
  declare static helperMethod: HelpersClass["helperMethod"];
  declare static helper: HelpersClass["helper"];
  declare static clearHelpers: HelpersClass["clearHelpers"];
  /** @internal */
  declare static _helpersForModification: HelpersClass["_helpersForModification"];
  /** @internal */
  declare static defineHelpersModule: HelpersClass["defineHelpersModule"];
  /** @internal */
  declare static defaultHelperModuleBang: HelpersClass["defaultHelperModuleBang"];
  declare static allHelpersFromPath: (typeof Resolution)["allHelpersFromPath"];
  declare static helperModulesFromPaths: (typeof Resolution)["helperModulesFromPaths"];
  declare static helperAttr: OmitThisParameter<typeof helperAttr>;
  declare static helpers: () => ActionViewBase;
  declare static modulesForHelpers: OmitThisParameter<typeof modulesForHelpers>;
  declare static viewCacheDependency: OmitThisParameter<typeof viewCacheDependency>;
  declare static fragmentCacheKey: OmitThisParameter<typeof fragmentCacheKey>;
  /** @internal */
  declare _helperProxy?: ActionViewBase | null;

  static isInheritViewContextClass = isInheritViewContextClass;
  static buildViewContextClass = buildViewContextClass;
  static viewContextClass = viewContextClass;
  /** @internal */
  static _viewContextClass?: typeof ActionViewBase;

  viewContextClass(): typeof ActionViewBase {
    return (
      this.constructor as unknown as { viewContextClass(): typeof ActionViewBase }
    ).viewContextClass();
  }

  viewContext(): ActionViewBase {
    return viewContext.call(this as unknown as ViewContextHost);
  }

  declare viewRenderer: typeof viewRenderer;

  declare static MODULES: Array<Parameters<typeof include>[1]>;

  static withoutModules(
    ...modules: Array<string | Parameters<typeof include>[1]>
  ): Array<Parameters<typeof include>[1]> {
    const mods = modules.map((m) => (typeof m === "string" ? constGet(ActionController, m) : m));
    return Base.MODULES.filter((m) => !mods.includes(m));
  }

  /** @internal */
  _protectedIvars(): readonly string[] {
    return PROTECTED_IVARS;
  }

  /** @internal */
  declare _lookupContext?: LookupContext;
  declare readonly lookupContext: LookupContext;
  declare detailsForLookup: typeof detailsForLookup;
  declare readonly viewPaths: PathSet;
  declare locale: string | null;
  declare templateExists: typeof templateExists;
  declare appendViewPath: (path: ViewPathsInput) => void;
  declare prependViewPath: (path: ViewPathsInput) => void;
  declare isAnyTemplates: typeof isAnyTemplates;

  declare defaultRender: typeof defaultRender;

  /**
   * @inventedArm if — PERMANENT
   * @inlinedFrom ActiveRecord::Railties::ControllerRuntime#initialize rails/v8.1.4.1/activerecord/lib/active_record/railties/controller_runtime.rb:26-29
   * @inlinedFrom ActionController::Instrumentation#initialize rails/v8.1.4.1/actionpack/lib/action_controller/metal/instrumentation.rb:23-26
   * @inlinedFrom ActionController::RequestForgeryProtection#initialize rails/v8.1.4.1/actionpack/lib/action_controller/metal/request_forgery_protection.rb:373-376
   * @inlinedFrom ActionView::Layouts#initialize rails/v8.1.4.1/actionview/lib/action_view/layouts.rb:361-364
   * @inlinedFrom ActionView::Rendering#initialize rails/v8.1.4.1/actionview/lib/action_view/rendering.rb:32-35
   * @inlinedFrom ActionController::UrlFor#initialize rails/v8.1.4.1/actionpack/lib/action_controller/metal/url_for.rb:32-35
   * @inlinedFrom ActionDispatch::Routing::UrlFor#initialize rails/v8.1.4.1/actionpack/lib/action_dispatch/routing/url_for.rb:111-114
   */
  constructor() {
    super();
    this._actionHasLayout = true;
    this._renderedFormat = null;
    (this as Record<symbol, unknown>)[_routesIvar] = null;
    this._urlOptions = null;
    this._markedForSameOriginVerification = null;
    this.viewRuntime = null;
    if (isModuleIncluded(new.target, TopLevel.ActiveRecord?.Railties.ControllerRuntime)) {
      (this as this & { dbRuntime: number | null }).dbRuntime = null;
    }
  }

  declare respondTo: (...mimes: Parameters<OmitThisParameter<typeof respondTo>>) => unknown;

  declare translate: OmitThisParameter<typeof translate>;
  declare t: OmitThisParameter<typeof t>;
  declare localize: OmitThisParameter<typeof localize>;
  declare l: OmitThisParameter<typeof l>;

  declare readonly notice: unknown;
  declare readonly alert: unknown;

  declare static config: () => Configuration;
  declare static configAccessor: (...names: string[]) => void;
  declare static logger: LoggerHost["logger"] | null;
  declare static requestForgeryProtectionToken: RequestForgeryProtectionHost["requestForgeryProtectionToken"];
  declare static forgeryProtectionStrategy: RequestForgeryProtectionHost["forgeryProtectionStrategy"];
  declare static allowForgeryProtection: RequestForgeryProtectionHost["allowForgeryProtection"];
  declare static logWarningOnCsrfFailure: RequestForgeryProtectionHost["logWarningOnCsrfFailure"];
  declare static forgeryProtectionOriginCheck: RequestForgeryProtectionHost["forgeryProtectionOriginCheck"];
  declare static perFormCsrfTokens: RequestForgeryProtectionHost["perFormCsrfTokens"];
  declare static csrfTokenStorageStrategy: RequestForgeryProtectionHost["csrfTokenStorageStrategy"];
  declare static protectFromForgery: OmitThisParameter<typeof protectFromForgery>;
  declare static skipForgeryProtection: OmitThisParameter<typeof skipForgeryProtection>;
  /** @internal */
  declare static protectionMethodClass: RequestForgeryProtectionHost["protectionMethodClass"];
  /** @internal */
  declare static storageStrategy: RequestForgeryProtectionHost["storageStrategy"];
  /** @internal */
  declare static isStorageStrategy: RequestForgeryProtectionHost["isStorageStrategy"];

  declare static allowBrowser: OmitThisParameter<(typeof AllowBrowserClassMethods)["allowBrowser"]>;

  declare static permissionsPolicy: OmitThisParameter<
    (typeof PermissionsPolicyClassMethods)["permissionsPolicy"]
  >;

  declare static contentSecurityPolicy: OmitThisParameter<typeof contentSecurityPolicy>;
  declare static contentSecurityPolicyReportOnly: OmitThisParameter<
    typeof contentSecurityPolicyReportOnly
  >;
  /** @internal */
  declare isContentSecurityPolicy: OmitThisParameter<typeof isContentSecurityPolicy>;
  /** @internal */
  declare contentSecurityPolicyNonce: OmitThisParameter<typeof contentSecurityPolicyNonce>;
  /** @internal */
  declare currentContentSecurityPolicy: OmitThisParameter<typeof currentContentSecurityPolicy>;

  declare static rateLimit: OmitThisParameter<(typeof RateLimitingClassMethods)["rateLimit"]>;

  declare static logAt: OmitThisParameter<typeof logAt>;
  declare static logProcessAction: typeof logProcessAction;
  declare static render: Renderer["render"];
  declare static renderer: Renderer;
  declare static setupRendererBang: () => void;

  declare static _defaultFormBuilder: unknown;
  declare static defaultFormBuilder: OmitThisParameter<typeof defaultFormBuilder>;
  declare defaultFormBuilder: () => unknown;

  /** @internal */
  declare instrumentPayload: typeof instrumentPayload;
  /** @internal */
  declare instrumentName: typeof instrumentName;

  /** @internal */
  declare static _parameterEncodings: ParameterEncodingHost["_parameterEncodings"];
  /** @internal */
  declare static setupParamEncode: typeof ParameterEncoding.ClassMethods.setupParamEncode;
  /** @internal */
  declare static actionEncodingTemplate: typeof ParameterEncoding.ClassMethods.actionEncodingTemplate;
  declare static skipParameterEncoding: typeof ParameterEncoding.ClassMethods.skipParameterEncoding;
  declare static paramEncoding: typeof ParameterEncoding.ClassMethods.paramEncoding;

  declare static _wrapperOptions: ParamsWrapperOptions;
  declare _wrapperOptions: ParamsWrapperOptions;
  declare static _isWrapperOptions: boolean;
  declare _isWrapperOptions: boolean;
  /** @internal */
  declare static _setWrapperOptions: OmitThisParameter<typeof _setWrapperOptions>;
  declare static wrapParameters: OmitThisParameter<typeof wrapParameters>;

  declare static httpBasicAuthenticateWith: OmitThisParameter<
    typeof HttpAuthentication.Basic.ControllerMethods.ClassMethods.httpBasicAuthenticateWith
  >;

  declare static rescueHandlers: unknown[][];
  declare static rescueFrom: typeof Rescuable.ClassMethods.rescueFrom;
  declare static rescueWithHandler: OmitThisParameter<
    typeof Rescuable.ClassMethods.rescueWithHandler
  >;
  declare static handlerForRescue: OmitThisParameter<
    typeof Rescuable.ClassMethods.handlerForRescue
  >;

  declare freshWhen: typeof freshWhen;
  declare isStale: typeof isStale;
  declare expiresIn: typeof expiresIn;
  declare expiresNow: typeof expiresNow;
  declare httpCacheForever: typeof httpCacheForever;
  declare noStore: typeof noStore;
  declare mustUnderstand: typeof mustUnderstand;
  /** @internal */
  declare combineEtags: typeof combineEtags;
  declare head: OmitThisParameter<typeof head>;

  /** @internal */
  declare _actionHasLayout?: boolean;
  /** @internal */
  declare _layoutConditions: Record<string, string[]>;
  /** @internal */
  declare _processRenderTemplateOptions: typeof _processRenderTemplateOptions;
  /** @internal */
  declare _renderTemplate: typeof _renderTemplate;
  /** @internal */
  declare _processFormat: typeof _processFormat;
  /** @internal */
  declare _processVariant: typeof _processVariant;
  /** @internal */
  declare _normalizeRender: typeof _normalizeRender;
  declare renderedFormat: OmitThisParameter<typeof renderedFormat>;
  /** @internal */
  declare _setHtmlContentType: typeof _setHtmlContentType;
  /** @internal */
  declare _setRenderedContentType: typeof _setRenderedContentType;
  /** @internal */
  declare _setVaryHeader: typeof _setVaryHeader;
  declare _renderToBodyWithRenderer: typeof _renderToBodyWithRenderer;
  /** @internal */
  declare _renderedFormat: unknown;
  /** @internal */
  declare _isConditionalLayout: typeof _isConditionalLayout;
  /** @internal */
  declare _layout: (
    lookupContext: LookupContext,
    formats: readonly string[],
    keys: readonly string[],
  ) => unknown;
  /** @internal */
  declare _layoutForOption: typeof _layoutForOption;
  /** @internal */
  declare _normalizeLayout: typeof _normalizeLayout;
  /** @internal */
  declare _defaultLayout: typeof _defaultLayout;
  /** @internal */
  declare _isIncludeLayout: typeof _isIncludeLayout;
  declare viewCacheDependencies: typeof viewCacheDependencies;
  declare combinedFragmentCacheKey: typeof combinedFragmentCacheKey;
  declare writeFragment: typeof writeFragment;
  declare readFragment: typeof readFragment;
  declare fragmentExist: typeof fragmentExist;
  declare expireFragment: typeof expireFragment;

  /** @internal */
  declare _urlOptions: Readonly<Record<string, unknown>> | null;
  /** @internal */
  declare _routes: unknown;
  /** @internal */
  declare _markedForSameOriginVerification: boolean | null;

  /** @internal */
  declare sendFileHeadersBang: typeof sendFileHeadersBang;

  declare rescueWithHandler: Rescuable["rescueWithHandler"];
  declare handlerForRescue: Rescuable["handlerForRescue"];
}

Base.MODULES = [
  AbstractControllerRendering,
  Translation,
  AssetPaths,
  Helpers,
  UrlFor,
  Redirecting,
  Layouts,
  Rendering,
  Renderers.All,
  ConditionalGet,
  EtagWithTemplateDigest,
  EtagWithFlash,
  Caching,
  MimeResponds,
  ImplicitRender,
  StrongParametersModule,
  ParameterEncoding,
  Cookies,
  Flash,
  FormBuilder,
  RequestForgeryProtection,
  ContentSecurityPolicy,
  PermissionsPolicy,
  RateLimiting,
  AllowBrowser,
  Streaming,
  DataStreaming,
  HttpAuthentication.Basic.ControllerMethods,
  HttpAuthentication.Digest.ControllerMethods,
  HttpAuthentication.Token.ControllerMethods,
  DefaultHeaders,
  Logging,
  Callbacks,
  Rescue,
  Instrumentation,
  ParamsWrapper,
];

for (const mod of Base.MODULES) {
  include(Base, mod);
}
Base.setupRendererBang();

ActionController.Base = Base;

runLoadHooks("action_controller_base", Base);
runLoadHooks("action_controller", Base);

export { DoubleRenderError };
