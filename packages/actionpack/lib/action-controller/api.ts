import { Metal } from "./metal.js";
import type { Callbacks as ASCallbacks, Extended } from "@blazetrails/activesupport";
import { ApiRendering } from "./api/api-rendering.js";
import {
  RateLimiting,
  type ClassMethods as RateLimitingClassMethods,
} from "./metal/rate-limiting.js";
import { Logging, type logAt } from "./metal/logging.js";
import {
  include,
  runLoadHooks,
  TopLevel,
  type Included,
  type Rescuable,
} from "@blazetrails/activesupport";
import { isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { ActionController } from "../namespaces.js";
import { Caching } from "./caching.js";
import { ConditionalGet } from "./metal/conditional-get.js";
import { BasicImplicitRender } from "./metal/basic-implicit-render.js";
import {
  DataStreaming,
  type SendDataOptions,
  type SendFileOptions,
} from "./metal/data-streaming.js";
import {
  Redirecting,
  type ActionOnRedirect,
  type RedirectToOptions,
  type RedirectToResponseOptions,
} from "./metal/redirecting.js";
import { Renderers } from "./metal/renderers.js";
import { DefaultHeaders } from "./metal/default-headers.js";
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
import {
  Rendering as AbstractControllerRendering,
  type render,
} from "../abstract-controller/rendering.js";
import type { Renderer } from "./renderer.js";
import { UrlFor } from "./metal/url-for.js";
import { _routesIvar } from "../action-dispatch/routing/url-for.js";
import type { Head } from "./metal/head.js";
import { Rescue } from "./metal/rescue.js";
import { Instrumentation } from "./metal/instrumentation.js";
import {
  Options as ParamsWrapperOptions,
  ParamsWrapper,
  type _setWrapperOptions,
  type wrapParameters,
} from "./metal/params-wrapper.js";
import { StrongParameters, type Parameters as Params } from "./metal/strong-parameters.js";

export interface API
  extends
    Included<typeof UrlFor>,
    Included<typeof Redirecting>,
    Included<typeof ConditionalGet>,
    Included<typeof Head>,
    Included<typeof DataStreaming> {
  render: OmitThisParameter<typeof render>;
  redirectTo(
    options?: RedirectToOptions<this>,
    responseOptions?: RedirectToResponseOptions,
  ): number | Promise<number>;
  redirectBack(
    options: Record<"fallbackLocation", RedirectToOptions<this>> & {
      allowOtherHost?: boolean;
    } & Record<string, unknown>,
  ): number | Promise<number>;
  redirectBackOrTo(
    fallbackLocation: RedirectToOptions<this>,
    options?: Parameters<typeof Redirecting.redirectBackOrTo>[1],
  ): number | Promise<number>;
  sendFile(path: string, options?: SendFileOptions): void;
  sendData(data: string | Uint8Array, options?: SendDataOptions): void | Promise<void>;
  viewAssigns(): Record<string, unknown>;
  isShowDetailedExceptions(): boolean;
  /** @internal */
  appendInfoToPayload(payload: Record<string, unknown>): void;
  /** @internal */
  cleanupViewRuntime<T>(block: () => T): T;
  /** @internal */
  haltedCallbackHook(filter: unknown, _: unknown): void;
  get defaultUrlOptions(): Record<string, unknown>;
  set defaultUrlOptions(value: Record<string, unknown>);
  get params(): Params;
  set params(value: Params | Record<string, unknown>);
}

export class API extends Metal {
  static {
    this.abstractBang();
  }

  declare static render: Renderer["render"];
  static withoutModules(
    ...modules: Array<string | Parameters<typeof include>[1]>
  ): Array<Parameters<typeof include>[1]> {
    const mods = modules.map((m) => (typeof m === "string" ? constGet(ActionController, m) : m));
    return API.MODULES.filter((m) => !mods.includes(m));
  }

  static MODULES: Array<Parameters<typeof include>[1]> = [
    AbstractControllerRendering,

    UrlFor,
    Redirecting,
    ApiRendering,
    Renderers.All,
    ConditionalGet,
    BasicImplicitRender,
    StrongParameters,
    RateLimiting,
    Caching,

    DataStreaming,
    DefaultHeaders,
    Logging,

    Callbacks,

    Rescue,

    Instrumentation,

    ParamsWrapper,
  ];

  declare static raiseOnOpenRedirects: boolean;
  declare static actionOnOpenRedirect: ActionOnRedirect;
  declare static actionOnPathRelativeRedirect: ActionOnRedirect;
  declare static allowedRedirectHosts: string[] | null;

  declare static defineCallbacks: Extended<typeof ASCallbacks.ClassMethods>["defineCallbacks"];
  declare static setCallback: Extended<typeof ASCallbacks.ClassMethods>["setCallback"];
  declare static skipCallback: Extended<typeof ASCallbacks.ClassMethods>["skipCallback"];
  declare static raiseOnMissingCallbackActions: boolean;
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

  declare static rateLimit: OmitThisParameter<(typeof RateLimitingClassMethods)["rateLimit"]>;

  declare static logAt: OmitThisParameter<typeof logAt>;

  declare static _wrapperOptions: ParamsWrapperOptions;
  declare _wrapperOptions: ParamsWrapperOptions;
  declare static _isWrapperOptions: boolean;
  declare _isWrapperOptions: boolean;
  /** @internal */
  declare static _setWrapperOptions: OmitThisParameter<typeof _setWrapperOptions>;
  declare static wrapParameters: OmitThisParameter<typeof wrapParameters>;
  declare static rescueHandlers: unknown[][];
  declare static rescueFrom: typeof Rescuable.ClassMethods.rescueFrom;

  /** @internal */
  declare _urlOptions: Readonly<Record<string, unknown>> | null;
  /** @internal */
  declare _routes: unknown;
  declare viewRuntime: number | null;

  /**
   * @inventedArm if — PERMANENT
   * @inlinedFrom ActiveRecord::Railties::ControllerRuntime#initialize rails/v8.1.4.1/activerecord/lib/active_record/railties/controller_runtime.rb:26-29
   * @inlinedFrom ActionController::Instrumentation#initialize rails/v8.1.4.1/actionpack/lib/action_controller/metal/instrumentation.rb:23-26
   * @inlinedFrom ActionController::UrlFor#initialize rails/v8.1.4.1/actionpack/lib/action_controller/metal/url_for.rb:32-35
   * @inlinedFrom ActionDispatch::Routing::UrlFor#initialize rails/v8.1.4.1/actionpack/lib/action_dispatch/routing/url_for.rb:111-114
   */
  constructor() {
    super();
    (this as Record<symbol, unknown>)[_routesIvar] = null;
    this._urlOptions = null;
    this.viewRuntime = null;
    if (isModuleIncluded(new.target, TopLevel.ActiveRecord?.Railties.ControllerRuntime)) {
      (this as this & { dbRuntime: number | null }).dbRuntime = null;
    }
  }
}

for (const mod of API.MODULES) {
  include(API, mod);
}

runLoadHooks("action_controller_api", API);
runLoadHooks("action_controller", API);
ActionController.API = API;
