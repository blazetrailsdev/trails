import { Thread } from "@blazetrails/ruby-compat/thread";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import {
  Concern,
  extractOptionsBang,
  isBlank,
  isPlainObject,
  symbolizeKeys,
  toParam,
} from "@blazetrails/activesupport";
import { MockRequest, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { classModule } from "@blazetrails/ruby-compat/class-module";
import {
  eachKey,
  except,
  type Hash,
  merge,
  block,
  mergeBang,
  update,
} from "@blazetrails/ruby-compat/hash";
import {
  appended,
  extend,
  include,
  type Included,
  rbObjClone,
  included,
  includedModules,
} from "@blazetrails/ruby-compat/include";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import {
  rbAnyToS,
  rbInspect,
  rbDeclareIvar,
  rbObjIvarGet,
  rbObjIvarSet,
  rbObjRespondTo,
  rbModMethodDefined,
  rbModDefineMethod,
  rbModUndefMethod,
  rbObjAsString,
} from "@blazetrails/ruby-compat/object";
import { chomp } from "@blazetrails/ruby-compat/string/chomp";
import { InvalidURIError, kernelURI, RFC2396_PARSER } from "@blazetrails/ruby-compat/uri/common";
import { Routing } from "../../namespaces.js";
import { Mapper, type Mapping } from "./mapper.js";
import { isIncludedMember } from "../../abstract-controller/trailties/routes-helpers.js";
import { deprecator } from "../deprecator.js";
import {
  Router as JourneyRouter,
  type RackishResponse,
  type RouterRequest,
} from "../journey/router.js";
import type { Route } from "../journey/route.js";
import {
  polymorphicUrl as polymorphicUrlFn,
  type PolymorphicArg,
  type PolymorphicHost,
  type PolymorphicMappingEntry,
  type PolymorphicOptions,
} from "./polymorphic-routes.js";
import {
  fullUrlFor as fullUrlForFn,
  routeFor as routeForFn,
  urlOptions as urlOptionsFn,
  type UrlForHost,
  type UrlForOptions,
  type UrlForRoutes,
  UrlFor,
  _routesIvar,
} from "./url-for.js";
import { Endpoint } from "./endpoint.js";
import { X_CASCADE } from "../constants.js";
import type { DispatchableControllerClass } from "./dispatcher.js";
import type { Response as AdResponse } from "../http/response.js";
import { RoutingError, UrlGenerationError } from "../../action-controller/metal/exceptions.js";
import { RoutesProxy, type ScriptNamer } from "./routes-proxy.js";
import { Parameters } from "../../action-controller/metal/strong-parameters.js";
import { Request as AdRequest } from "../http/request.js";
import { ActiveSupport, camelize, NameError, squish } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/activemodel";
import { Utils } from "../journey/router/utils.js";
import { URL, type UrlOptions } from "../http/url.js";
import { Routes as JourneyRoutes } from "../journey/routes.js";
import {
  Formatter as JourneyFormatter,
  type MissingRoute,
  type RouteWithParams,
} from "../journey/formatter.js";

/** @internal */
function toS(v: unknown): string {
  return rbObjAsString(v);
}

function shallowEqual(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) if (!Object.hasOwn(b, k) || a[k] !== b[k]) return false;
  return true;
}

type CustomUrlHelperHost = PolymorphicHost & {
  routeFor(name: string, ...args: unknown[]): string;
} & Record<string, unknown>;

/** @internal */
export class CustomUrlHelper {
  readonly name: string;
  readonly defaults: Record<string, unknown>;
  readonly block: (this: CustomUrlHelperHost, ...args: unknown[]) => object | string | symbol;

  constructor(
    name: string,
    defaults: Record<string, unknown>,
    block: (this: CustomUrlHelperHost, ...args: unknown[]) => object | string | symbol,
  ) {
    this.name = name;
    this.defaults = defaults;
    this.block = block;
  }

  call(t: PolymorphicHost, args: unknown[], onlyPath = false): string | Promise<string> {
    const options = extractOptionsBang(args);
    const urlFor = (target: object | string | symbol): string => {
      const url = t.fullUrlFor!(target);

      if (onlyPath) {
        return "/" + (url.match(/(?<!\/)\/(?!\/)(.*)$/s)?.[1] ?? "");
      } else {
        return url;
      }
    };
    const target = this.evalBlock(t, args, options);
    return target instanceof Promise ? target.then(urlFor) : urlFor(target);
  }

  /** @internal */
  private evalBlock(
    t: PolymorphicHost,
    args: unknown[],
    options: Record<string, unknown>,
  ): object | string | symbol {
    return this.block.apply(t as CustomUrlHelperHost, [...args, this.mergeDefaults(options)]);
  }

  /** @internal */
  private mergeDefaults(options: Record<string, unknown>): Record<string, unknown> {
    return this.defaults ? { ...this.defaults, ...options } : options;
  }
}

export class Generator {
  readonly options: Record<string, unknown>;
  readonly recall: Record<string, unknown>;
  readonly set: RouteSet;
  readonly namedRoute: string | null | undefined;

  constructor(
    namedRoute: string | null | undefined,
    options: Record<string, unknown>,
    recall: Record<string, unknown>,
    set: RouteSet,
  ) {
    this.namedRoute = namedRoute;
    this.options = options;
    this.recall = recall;
    this.set = set;

    this.normalizeOptionsBang();
    this.normalizeControllerActionIdBang();
    this.useRelativeControllerBang();
    this.normalizeControllerBang();
  }

  get controller(): string {
    return this.options["controller"] as string;
  }

  get currentController(): string {
    return this.recall["controller"] as string;
  }

  useRecallFor(key: string): unknown {
    if (
      this.recall[key] != null &&
      this.recall[key] !== false &&
      (!Object.hasOwn(this.options, key) || this.options[key] === this.recall[key])
    ) {
      if (!this.isNamedRouteExists() || this.segmentKeys().includes(key)) {
        return (this.options[key] = this.recall[key]);
      }
    }
    return null;
  }

  normalizeOptionsBang(): void {
    if (this.options["controller"] != null && this.options["controller"] !== false) {
      if (this.options["action"] == null || this.options["action"] === false) {
        this.options["action"] = "index";
      }
      this.options["controller"] = toS(this.options["controller"]);
    }

    if ("action" in this.options) {
      const action = this.options["action"];
      this.options["action"] = toS(action != null && action !== false ? action : "index");
    }
  }

  normalizeControllerActionIdBang(): void {
    const controller = this.useRecallFor("controller");
    if (controller == null || controller === false) return;
    const action = this.useRecallFor("action");
    if (action == null || action === false) return;
    this.useRecallFor("id");
  }

  useRelativeControllerBang(): void {
    if (
      this.namedRoute == null &&
      this.isDifferentController() &&
      !this.controller.startsWith("/")
    ) {
      const oldParts = this.currentController.split("/");
      const size = (this.controller.match(/\//g) ?? []).length + 1;
      const parts = [...oldParts.slice(0, -size), this.controller];
      this.options["controller"] = parts.join("/");
    }
  }

  normalizeControllerBang(): void {
    if (this.controller != null && (this.controller as unknown) !== false) {
      if (this.controller.startsWith("/")) {
        this.options["controller"] = this.controller.slice(1);
      } else {
        this.options["controller"] = this.controller;
      }
    }
  }

  generate(): RouteWithParams | MissingRoute {
    return this.set.formatter.generate(this.namedRoute ?? null, this.options, this.recall);
  }

  isDifferentController(): boolean {
    if (this.currentController == null || (this.currentController as unknown) === false) {
      return false;
    }
    return toParam(this.controller) !== toParam(this.currentController);
  }

  /** @internal */
  private isNamedRouteExists(): unknown {
    return this.namedRoute != null && this.set.namedRoutes.get(this.namedRoute);
  }

  /** @internal */
  private segmentKeys(): readonly string[] {
    return this.set.namedRoutes.get(this.namedRoute!)!.segmentKeys;
  }
}

export type DrawCallback = (this: Mapper) => void;

export class Dispatcher extends Endpoint {
  private readonly _raiseOnNameError: boolean;

  constructor(raiseOnNameError: boolean) {
    super();
    this._raiseOnNameError = raiseOnNameError;
  }

  dispatcher(): boolean {
    return true;
  }

  async serve(req: RouterRequest): Promise<RackishResponse> {
    try {
      const params = req.pathParameters;
      const controller = this._controller(req);
      const res = await controller.makeResponseBang(req as AdRequest);
      return await this._dispatch(controller, params["action"] as string, req, res);
    } catch (error) {
      if (error instanceof RoutingError) {
        if (this._raiseOnNameError) throw error;
        return [404, { [X_CASCADE]: "pass" }, []] as RackishResponse;
      }
      throw error;
    }
  }

  /** @internal */
  protected _controller(req: RouterRequest): DispatchableControllerClass {
    return (req as AdRequest).controllerClass() as DispatchableControllerClass;
  }

  /** @internal */
  protected async _dispatch(
    controller: DispatchableControllerClass,
    action: string,
    req: RouterRequest,
    res: AdResponse,
  ): Promise<RackishResponse> {
    return (await controller.dispatch(action, req as AdRequest, res)) as RackishResponse;
  }
}

export class StaticDispatcher extends Dispatcher {
  private readonly _controllerClass: DispatchableControllerClass;

  constructor(controllerClass: DispatchableControllerClass) {
    super(false);
    this._controllerClass = controllerClass;
  }

  /** @internal */
  protected override _controller(_req: RouterRequest): DispatchableControllerClass {
    return this._controllerClass;
  }
}

export class Config {
  relativeUrlRoot: string | null;
  apiOnly: boolean | null;
  defaultScope: Record<string, unknown> | null;

  constructor(
    relativeUrlRoot: string | null = null,
    apiOnly: boolean | null = null,
    defaultScope: Record<string, unknown> | null = null,
  ) {
    this.relativeUrlRoot = relativeUrlRoot;
    this.apiOnly = apiOnly;
    this.defaultScope = defaultScope;
  }
}

export const MountedHelpers = class {
  static readonly [classModule] = true;

  /** @internal */
  static readonly [included] = (base: unknown): void => {
    if (typeof base === "function") {
      mountedHelpersIncluders.add(new WeakRef((base as { prototype: object }).prototype));
      for (const key of Object.getOwnPropertyNames(MountedHelpers.prototype)) {
        if (key.startsWith("_") && Object.hasOwn(MountedHelpers.prototype, key.slice(1))) {
          rbDeclareIvar(base, `@${key}`, `_${key}`);
        }
      }
    }
  };
};
extend(MountedHelpers, Concern);
include(MountedHelpers, UrlFor);

/**
 * The prototypes that included {@link MountedHelpers}, so a helper
 * `define_mounted_helper` adds later reaches them as Ruby's
 * `rb_include_module` reaches a module's existing includers
 * (vendor/ruby/v3.3.11/class.c:1179-1215).
 */
const mountedHelpersIncluders = new Set<WeakRef<object>>();

export class UrlHelper {
  static create(route: Route, options: Record<string, unknown>, routeName: string): UrlHelper {
    if (this.isOptimizeHelper(route)) {
      return new UrlHelper.OptimizedUrlHelper(route, options, routeName);
    } else {
      return new this(route, options, routeName);
    }
  }

  static isOptimizeHelper(route: Route): boolean {
    return Object.keys(route.path.requirements).length === 0 && !route.isGlob();
  }

  readonly routeName: string;

  declare static OptimizedUrlHelper: typeof OptimizedUrlHelper;

  /** @internal */
  protected readonly options: Record<string, unknown>;
  readonly #segmentKeys: string[];
  /** @internal */
  protected readonly route: Route;

  constructor(route: Route, options: Record<string, unknown>, routeName: string) {
    this.options = options;
    this.#segmentKeys = [...new Set(route.segmentKeys)];
    this.route = route;
    this.routeName = routeName;
  }

  call(
    t: UrlHelperContext,
    methodName: string,
    args: unknown[],
    innerOptions: Record<string, unknown> | Hash<string, unknown> | undefined,
    urlStrategy: UrlStrategy,
  ): string {
    const controllerOptions = t.urlOptions();
    const options = { ...controllerOptions, ...this.options };
    const hash = this.handlePositionalArgs(
      controllerOptions,
      innerOptions ?? {},
      args,
      options,
      this.#segmentKeys,
    );
    return t._routes.urlFor(hash, this.routeName, urlStrategy, methodName);
  }

  /**
   * @inventedArm block — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @perf 1.3x — PERMANENT
   */
  handlePositionalArgs(
    controllerOptions: Record<string, unknown>,
    innerOptions: Record<string, unknown> | Hash<string, unknown>,
    args: unknown[],
    result: Record<string, unknown>,
    pathParams: string[],
  ): Record<string, unknown> {
    if (args.length > 0) {
      const pathParamsSize = pathParams.includes("format")
        ? pathParams.length - 1
        : pathParams.length;

      if (args.length < pathParamsSize) {
        pathParams = pathParams.filter((k) => !Object.hasOwn(controllerOptions, k));
        const supplied = {
          ...((result["pathParams"] as Record<string, unknown> | undefined) ?? {}),
          ...result,
        };
        pathParams = pathParams.filter((k) => !Object.hasOwn(supplied, k));
      } else {
        pathParams = [...pathParams];
      }
      eachKey(innerOptions, (key) => {
        const at = pathParams.indexOf(key);
        if (at !== -1 && args[at] !== null) pathParams.splice(at, 1);
      });

      args.forEach((arg, index) => {
        const param = pathParams[index];
        if (param) result[param] = arg;
      });
    }

    if (!args.includes(null)) return mergeBang(result, innerOptions);

    return mergeBang(
      result,
      innerOptions,
      block((key: string, oldval: unknown, newval: unknown) =>
        args[pathParams.indexOf(key)] === null ? oldval : newval,
      ),
    );
  }
}

export class OptimizedUrlHelper extends UrlHelper {
  readonly argSize: number;
  /** @internal */
  private readonly requiredParts: readonly string[];

  constructor(route: Route, options: Record<string, unknown>, routeName: string) {
    super(route, options, routeName);
    this.requiredParts = this.route.requiredParts;
    this.argSize = this.requiredParts.length;
  }

  override call(
    t: UrlHelperContext,
    methodName: string,
    args: unknown[],
    innerOptions: Record<string, unknown> | Hash<string, unknown> | undefined,
    urlStrategy: UrlStrategy,
  ): string {
    if (args.length === this.argSize && !innerOptions && this.optimizeRoutesGeneration(t)) {
      const options: Record<string, unknown> = { ...t.urlOptions(), ...this.options };
      let path = this.optimizedHelper(args);
      const trailingSlash = options["trailingSlash"];
      if (trailingSlash != null && trailingSlash !== false && !path.endsWith("/")) path += "/";
      options["path"] = path;

      const originalScriptName = options["originalScriptName"] as string | null | undefined;
      delete options["originalScriptName"];
      let scriptName = t._routes.findScriptName(options);

      if (originalScriptName != null && (originalScriptName as unknown) !== false) {
        scriptName = originalScriptName + scriptName;
      }

      options["scriptName"] = scriptName;

      return urlStrategy(options);
    } else {
      return super.call(t, methodName, args, innerOptions, urlStrategy);
    }
  }

  /** @internal */
  private optimizedHelper(args: unknown[]): string {
    const params = this.parameterizeArgs(args, () => {
      this.raiseGenerationError(args);
    });

    return this.route.format(params);
  }

  /** @internal */
  private optimizeRoutesGeneration(t: UrlHelperContext): boolean {
    return t.optimizeRoutesGeneration();
  }

  /** @internal */
  private parameterizeArgs(args: unknown[], block: (key: string) => void): Record<string, unknown> {
    const params: Record<string, unknown> = {};
    for (let i = 0; i < this.argSize; i++) {
      const key = this.requiredParts[i];
      const value = toParam(args[i]);
      if (value == null || value === "") block(key);
      params[key] = value;
    }
    return params;
  }

  /** @internal */
  private raiseGenerationError(args: unknown[]): never {
    const missingKeys: string[] = [];
    const params = this.parameterizeArgs(args, (missingKey) => {
      missingKeys.push(missingKey);
    });
    const merged = { ...this.route.requirements, ...params };
    const constraints = Object.fromEntries(
      Object.entries(merged).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    );
    let message = `No route matches ${rbInspect(symbolizeKeys(constraints))}`;
    message += `, missing required keys: ${rbInspect(missingKeys.sort().map((k) => `:${k}`))}`;

    throw new UrlGenerationError(message);
  }
}
UrlHelper.OptimizedUrlHelper = OptimizedUrlHelper;

type UrlStrategy = (options: UrlOptions) => string;

const PATH: UrlStrategy = (options) => URL.pathFor(options);

const UNKNOWN: UrlStrategy = (options) => URL.urlFor(options);

export interface UrlHelperContext {
  /** @internal */
  _routes: RouteSet;
  urlOptions(): Record<string, unknown>;
  optimizeRoutesGeneration(): boolean;
}

export type NamedRouteHelper = (
  this: UrlHelperContext,
  ...args: unknown[]
) => string | Promise<string>;

type NamedRouteHelpersModule = { prototype: Record<string, NamedRouteHelper> };

export class NamedRouteCollection {
  /** @internal */
  private readonly _routes: Map<string, Route> = new Map();
  readonly pathHelpersModule: NamedRouteHelpersModule = class {
    static readonly [classModule] = true;
    [name: string]: NamedRouteHelper;
  };
  readonly urlHelpersModule: NamedRouteHelpersModule = class {
    static readonly [classModule] = true;
    [name: string]: NamedRouteHelper;
  };
  /** @internal */
  private readonly pathHelpers: Set<string> = new Set();
  /** @internal */
  private readonly urlHelpers: Set<string> = new Set();
  /** @internal */
  private readonly _includers = new Set<IncludedHelpers>();

  /** @internal */
  get routes(): ReadonlyMap<string, Route> {
    return this._routes;
  }

  isRouteDefined(name: string): boolean {
    return this.pathHelpers.has(name) || this.urlHelpers.has(name);
  }

  helperNames(): string[] {
    return [...this.pathHelpers, ...this.urlHelpers];
  }

  clearBang(): void {
    for (const helper of this.pathHelpers) {
      delete this.pathHelpersModule.prototype[helper];
      this._removeFromIncluders(helper);
    }

    for (const helper of this.urlHelpers) {
      delete this.urlHelpersModule.prototype[helper];
      this._removeFromIncluders(helper);
    }

    this._routes.clear();
    this.pathHelpers.clear();
    this.urlHelpers.clear();
  }

  add(name: string, route: Route): void {
    const pathName = camelize(`${name}_path`, "lower");
    const urlName = camelize(`${name}_url`, "lower");

    if (this._routes.has(name)) {
      rbModUndefMethod(this.pathHelpersModule, pathName);
      rbModUndefMethod(this.urlHelpersModule, urlName);
    }
    this._routes.set(name, route);

    const helper = UrlHelper.create(route, route.defaults, name);
    this.defineUrlHelper(this.pathHelpersModule, pathName, helper, PATH);
    this.defineUrlHelper(this.urlHelpersModule, urlName, helper, UNKNOWN);

    this.pathHelpers.add(pathName);
    this.urlHelpers.add(urlName);
  }

  get(name: string): Route | undefined {
    return this._routes.get(name);
  }

  isKey(name: string | null | undefined): boolean {
    if (name == null) return false;
    return this._routes.has(name);
  }

  clear(): void {
    this.clearBang();
  }

  each(block: (name: string, route: Route) => void): this {
    this.routes.forEach((route, name) => block(name, route));
    return this;
  }

  names(): string[] {
    return [...this._routes.keys()];
  }

  length(): number {
    return this._routes.size;
  }

  addUrlHelper(
    name: string,
    defaults: Record<string, unknown>,
    block: (this: CustomUrlHelperHost, ...args: unknown[]) => object | string | symbol,
  ): this {
    const helper = new CustomUrlHelper(name, defaults, block);
    const pathName = camelize(`${name}_path`, "lower");
    const urlName = camelize(`${name}_url`, "lower");

    this.pathHelpersModule.prototype[pathName] = function (
      this: UrlHelperContext,
      ...args: unknown[]
    ) {
      return helper.call(this, args, true);
    };
    rbClearMethodCache();
    this._appendToIncluders(pathName, this.pathHelpersModule.prototype[pathName], true);

    this.urlHelpersModule.prototype[urlName] = function (
      this: UrlHelperContext,
      ...args: unknown[]
    ) {
      return helper.call(this, args, false);
    };
    rbClearMethodCache();
    this._appendToIncluders(urlName, this.urlHelpersModule.prototype[urlName], false);

    this.pathHelpers.add(pathName);
    this.urlHelpers.add(urlName);

    return this;
  }

  static UrlHelper = UrlHelper;

  private defineUrlHelper(
    mod: NamedRouteHelpersModule,
    name: string,
    helper: UrlHelper,
    urlStrategy: UrlStrategy,
  ): void {
    const method = function (this: UrlHelperContext, ...args: unknown[]): string {
      const last = args[args.length - 1];
      let options: Record<string, unknown> | Hash<string, unknown> | undefined;
      if (isPlainObject(last)) {
        options = args.pop() as Record<string, unknown>;
      } else if (last instanceof Parameters) {
        options = (args.pop() as Parameters).toH();
      }
      return helper.call(this, name, args, options, urlStrategy);
    };
    rbModDefineMethod(mod, name, method);
    this._appendToIncluders(name, method, mod === this.pathHelpersModule);
  }

  /**
   * Records a class prototype, or a module's singleton, that this
   * collection's helpers were copied onto, so a route drawn later reaches it as Ruby's
   * `rb_include_module` reaches a module's existing includers
   * (vendor/ruby/v3.3.11/class.c:1179-1215).
   *
   * Without `installed`, the members `include()` / `extend()` just copied are
   * read back off `proto`. Every such caller registers in the same synchronous
   * step as the copy, so no helper can be redefined in between and the match
   * is exact; only `RoutesHelpers.with` stacks several route sets on one
   * prototype, and it passes its own `includes` chain.
   *
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _appendIncluder(
    proto: object,
    supportsPath: boolean,
    installed?: Map<string, PropertyDescriptor>,
    includes?: Map<string, PropertyDescriptor>[],
    wrap?: (name: string, descriptor: PropertyDescriptor) => PropertyDescriptor,
  ): void {
    if (!installed) {
      installed = new Map();
      const modules = supportsPath
        ? [this.urlHelpersModule, this.pathHelpersModule]
        : [this.urlHelpersModule];
      for (const mod of modules) {
        for (const [name, method] of Object.entries(
          Object.getOwnPropertyDescriptors(mod.prototype),
        )) {
          const own = Object.getOwnPropertyDescriptor(proto, name);
          if (name !== "constructor" && own && own.value === method.value) installed.set(name, own);
        }
      }
    }
    if (!includes) {
      const below = new Map<string, PropertyDescriptor>();
      const klass = (proto as { constructor?: unknown }).constructor;
      if (typeof klass === "function" && klass.prototype === proto) {
        for (const mod of includedModules(klass)) {
          const members =
            typeof mod === "function" ? (mod as { prototype: object }).prototype : mod;
          if (members == null) continue;
          for (const [name, method] of Object.entries(Object.getOwnPropertyDescriptors(members))) {
            const own = Object.getOwnPropertyDescriptor(proto, name);
            if (
              name !== "constructor" &&
              own &&
              own.value === method.value &&
              own.get === method.get &&
              own.set === method.set &&
              !installed.has(name)
            )
              below.set(name, own);
          }
        }
      }
      includes = [below, installed];
    }
    this._includers.add({
      proto: new WeakRef(proto),
      supportsPath,
      installed,
      includes,
      wrap,
    });
  }

  /** @internal */
  private _appendToIncluders(name: string, method: unknown, isPath: boolean): void {
    for (const includer of this._includers) {
      const proto = includer.proto.deref();
      if (!proto) {
        this._includers.delete(includer);
        continue;
      }
      if (isPath && !includer.supportsPath) continue;
      const raw = { value: method, writable: true, configurable: true, enumerable: false };
      const descriptor = includer.wrap ? includer.wrap(name, raw) : raw;
      const below = includer.includes.slice(0, includer.includes.indexOf(includer.installed) + 1);
      const isOutranked =
        Object.hasOwn(proto, name) &&
        !below.some((included) => isIncludedMember(proto, name, included));
      includer.installed.set(name, descriptor);
      if (!isOutranked) Object.defineProperty(proto, name, descriptor);
      rbClearMethodCache();
    }
  }

  /** @internal */
  private _removeFromIncluders(name: string): void {
    for (const includer of this._includers) {
      const proto = includer.proto.deref();
      if (!proto || !includer.installed.has(name)) continue;
      const isShadowing = isIncludedMember(proto, name, includer.installed);
      includer.installed.delete(name);
      if (!isShadowing) continue;
      delete (proto as Record<string, unknown>)[name];
      const below = includer.includes
        .slice(0, includer.includes.indexOf(includer.installed))
        .reverse()
        .find((included) => included.has(name));
      if (below) Object.defineProperty(proto, name, below.get(name)!);
      rbClearMethodCache();
    }
  }
}

interface IncludedHelpers {
  proto: WeakRef<object>;
  supportsPath: boolean;
  installed: Map<string, PropertyDescriptor>;
  includes: Map<string, PropertyDescriptor>[];
  wrap?: (name: string, descriptor: PropertyDescriptor) => PropertyDescriptor;
}

export type UrlHelpersModule = { prototype: object } & Record<
  `${string}Url`,
  (...args: unknown[]) => string
> & {
    _proxy: Included<typeof import("./url-for.js")> & { readonly _routes: RouteSet };
    dupForReinclude?: UrlHelpersModule;
    urlFor(options: UrlForOptions): string;
    fullUrlFor(options: UrlForOptions): string;
    routeFor(name: string, ...args: unknown[]): string;
    optimizeRoutesGeneration(): boolean;
    polymorphicUrl(recordOrHashOrArray: PolymorphicArg, options?: PolymorphicOptions): string;
    polymorphicPath(recordOrHashOrArray: PolymorphicArg, options?: PolymorphicOptions): string;
    readonly _routes: RouteSet;
    urlOptions(): Record<string, unknown>;
    included(base: unknown, block?: (this: any) => void): void;
  };

export class RouteSet {
  static readonly RESERVED_OPTIONS: readonly string[] = [
    "host",
    "protocol",
    "port",
    "subdomain",
    "domain",
    "tldLength",
    "trailingSlash",
    "anchor",
    "params",
    "onlyPath",
    "scriptName",
    "originalScriptName",
  ];

  static NamedRouteCollection = NamedRouteCollection;
  static MountedHelpers = MountedHelpers;

  namedRoutes: NamedRouteCollection = new NamedRouteCollection();
  /** @internal */
  private _config: Config;
  disableClearAndFinalize = false;
  resourcesPathNames: Record<string, string> = { new: "new", edit: "edit" };
  drawPaths: Array<string | Pathname> = [];
  readonly envKey: string = `ROUTES_${(RouteSet._envSeq = (RouteSet._envSeq ?? 0) + 1)}_SCRIPT_NAME`;
  private static _envSeq?: number;
  set: JourneyRoutes = new JourneyRoutes();
  router: JourneyRouter = new JourneyRouter(this.set);
  formatter: JourneyFormatter = new JourneyFormatter(this);
  /** @internal */
  private _urlHelpersWithPaths?: UrlHelpersModule;
  /** @internal */
  private _urlHelpersWithoutPaths?: UrlHelpersModule;
  defaultUrlOptions: Record<string, unknown> = {};
  private readonly _append: DrawCallback[] = [];
  private readonly _prepend: DrawCallback[] = [];
  private _finalized = false;
  /** @internal */
  private readonly _polymorphicMappings: Map<string, PolymorphicMappingEntry> = new Map();
  /** @internal */
  _routes: UrlForRoutes = this;

  get polymorphicMappings(): Map<string, PolymorphicMappingEntry> {
    return this._polymorphicMappings;
  }

  static defaultResourcesPathNames(): Record<string, string> {
    return { new: "new", edit: "edit" };
  }

  static newWithConfig(
    this: new (config?: Config) => RouteSet,
    config: Partial<Record<"relativeUrlRoot" | "apiOnly" | "defaultScope", unknown>>,
  ): RouteSet {
    const routeSetConfig = rbObjClone(RouteSet.DEFAULT_CONFIG);

    if (rbObjRespondTo(config, "relativeUrlRoot")) {
      routeSetConfig.relativeUrlRoot = config.relativeUrlRoot as string | null;
    }

    if (rbObjRespondTo(config, "apiOnly")) {
      routeSetConfig.apiOnly = config.apiOnly as boolean | null;
    }

    if (rbObjRespondTo(config, "defaultScope")) {
      routeSetConfig.defaultScope = config.defaultScope as Record<string, unknown> | null;
    }

    return new this(routeSetConfig);
  }

  static Config = Config;

  static readonly DEFAULT_CONFIG: Config = new Config(null, false, null);

  constructor(config: Config = rbObjClone(RouteSet.DEFAULT_CONFIG)) {
    this._config = config;
  }

  routes(): JourneyRoutes {
    return this.set;
  }

  get relativeUrlRoot(): string | null {
    return this._config.relativeUrlRoot;
  }
  isApiOnly(): boolean | null {
    return this._config.apiOnly;
  }
  get defaultScope(): Record<string, unknown> | null {
    return this._config.defaultScope;
  }
  set defaultScope(value: Record<string, unknown> | null) {
    this._config.defaultScope = value;
  }

  requestClass(): typeof AdRequest {
    return AdRequest;
  }

  /** @internal */
  makeRequest(env: RackEnv): AdRequest {
    return new (this.requestClass())(env);
  }

  defaultEnv(): RackEnv {
    const cachedOpts = this._defaultEnv?.["action_dispatch.routes.default_url_options"] as
      Record<string, unknown> | undefined;
    if (this._defaultEnv && cachedOpts && shallowEqual(cachedOpts, this.defaultUrlOptions)) {
      return this._defaultEnv;
    }
    const urlOptions = Object.freeze({ ...this.defaultUrlOptions });
    const uri = kernelURI(URL.fullUrlFor({ host: "example.org", ...urlOptions }));

    this._defaultEnv = Object.freeze({
      "action_dispatch.routes": this,
      "action_dispatch.routes.default_url_options": urlOptions,
      HTTPS: uri.scheme === "https" ? "on" : "off",
      "rack.url_scheme": uri.scheme,
      HTTP_HOST: uri.port === uri.defaultPort ? uri.host : `${uri.host}:${uri.port}`,
      SCRIPT_NAME: chomp(uri.path!, "/"),
      "rack.input": "",
    });
    return this._defaultEnv;
  }

  fromRequirements(requirements: Record<string, unknown>): Route | undefined {
    return this.routes().routes.find((r) => shallowEqual(r.requirements, requirements));
  }

  inspect(): string {
    return rbAnyToS(this);
  }

  urlHelpers(
    supportsPath?: true,
  ): UrlHelpersModule & Record<`${string}Path`, (...args: unknown[]) => string>;
  urlHelpers(supportsPath?: boolean): UrlHelpersModule;
  urlHelpers(supportsPath = true): UrlHelpersModule {
    if (supportsPath) {
      return (this._urlHelpersWithPaths ??= this.generateUrlHelpers(true));
    }
    return (this._urlHelpersWithoutPaths ??= this.generateUrlHelpers(false));
  }

  generateUrlHelpers(supportsPath: boolean): UrlHelpersModule {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const routes = this;

    let _proxy: UrlHelpersModule["_proxy"] | undefined;
    const build = (): UrlHelpersModule => {
      const self = class {
        static readonly [classModule] = true;

        declare static _proxy: UrlHelpersModule["_proxy"];
        declare static dupForReinclude?: UrlHelpersModule;

        static urlFor(options: UrlForOptions): string {
          return this._proxy.urlFor(options);
        }

        static fullUrlFor(options: UrlForOptions): string {
          return this._proxy.fullUrlFor(options);
        }

        static routeFor(name: string, ...args: unknown[]): string {
          return this._proxy.routeFor(name, ...args);
        }

        static optimizeRoutesGeneration(): boolean {
          return this._proxy.optimizeRoutesGeneration();
        }

        static polymorphicUrl(
          recordOrHashOrArray: PolymorphicArg,
          options: PolymorphicOptions = {},
        ): string {
          return this._proxy.polymorphicUrl(recordOrHashOrArray, options);
        }

        static polymorphicPath(
          recordOrHashOrArray: PolymorphicArg,
          options: PolymorphicOptions = {},
        ): string {
          return this._proxy.polymorphicPath(recordOrHashOrArray, options);
        }

        /** @internal */
        static get _routes(): RouteSet {
          return this._proxy._routes;
        }

        static urlOptions(): Record<string, unknown> {
          return {};
        }

        /** @internal */
        get _routes(): RouteSet {
          return (
            (this as unknown as Record<symbol, RouteSet | null | undefined>)[_routesIvar] ?? routes
          );
        }

        /** @internal */
        set _routes(value: RouteSet | null) {
          (this as unknown as Record<symbol, RouteSet | null | undefined>)[_routesIvar] = value;
        }

        /** @internal */
        _generatePathsByDefault(): boolean {
          return supportsPath;
        }
      } as unknown as UrlHelpersModule;
      extend(self, Concern);
      include(self, UrlFor);

      if (_proxy) {
        self._proxy = _proxy;
      } else {
        const proxyClass = class {
          /** @internal */
          readonly _routes: RouteSet;

          constructor(routes: RouteSet) {
            this._routes = routes;
          }

          optimizeRoutesGeneration(): boolean {
            return this._routes.isOptimizeRoutesGeneration();
          }
        };
        include(proxyClass, UrlFor);
        include(proxyClass, routes.namedRoutes.pathHelpersModule);
        include(proxyClass, routes.namedRoutes.urlHelpersModule);
        routes.namedRoutes._appendIncluder(proxyClass.prototype, true);

        self._proxy = _proxy = new proxyClass(routes) as unknown as UrlHelpersModule["_proxy"];
      }

      const urlHelpers = routes.namedRoutes.urlHelpersModule;

      extend(self, urlHelpers);

      include(self, urlHelpers);

      if (supportsPath) {
        const pathHelpers = routes.namedRoutes.pathHelpersModule;

        include(self, pathHelpers);
        extend(self, pathHelpers);
      }
      routes.namedRoutes._appendIncluder(self, supportsPath);

      self.included(null, function (this: object) {
        Object.defineProperty(this, "_routes", { get: () => routes, configurable: true });
      });

      Object.defineProperty(self, appended, {
        value: (base: { prototype: object }) =>
          routes.namedRoutes._appendIncluder(base.prototype, supportsPath),
        configurable: true,
      });

      const concernIncluded = self.included;
      self.included = function (this: UrlHelpersModule, base: unknown): void {
        concernIncluded.call(this, base);
        if (
          rbObjRespondTo(base, "_routes") &&
          (base as { _routes: unknown })._routes !== this._proxy._routes
        ) {
          this.dupForReinclude ??= build();
          include(base as new () => unknown, this.dupForReinclude);
        }
      };
      return self;
    };
    return build();
  }

  mountedHelpers(): typeof MountedHelpers {
    return MountedHelpers;
  }

  defineMountedHelper(name: string, scriptNamer: ScriptNamer | null = null): void {
    name = camelize(name, "lower");
    if (rbModMethodDefined(MountedHelpers, name)) return;

    // eslint-disable-next-line @typescript-eslint/no-this-alias -- `routes = self` (`route_set.rb:514`).
    const routes = this;
    const helpers = routes.urlHelpers();

    Object.defineProperty(MountedHelpers.prototype, `_${name}`, {
      value: function (this: UrlForHost & { _routesContext(): UrlForHost }): RoutesProxy {
        return new RoutesProxy(routes, this._routesContext(), helpers, scriptNamer);
      },
      writable: true,
      configurable: true,
    });
    rbClearMethodCache();

    Object.defineProperty(MountedHelpers.prototype, name, {
      configurable: true,
      get(this: Record<string, unknown>): RoutesProxy {
        const ivar = `@_${name}`;
        let proxy = rbObjIvarGet(this, ivar) as RoutesProxy | null;
        if (proxy == null) {
          proxy = (this[`_${name}`] as () => RoutesProxy).call(this);
          rbObjIvarSet(this, ivar, proxy);
        }
        return proxy;
      },
    });
    rbClearMethodCache();

    rbDeclareIvar(MountedHelpers, `@_${name}`, `__${name}`);
    for (const includer of mountedHelpersIncluders) {
      const proto = includer.deref();
      if (!proto) {
        mountedHelpersIncluders.delete(includer);
        continue;
      }
      rbDeclareIvar({ prototype: proto }, `@_${name}`, `__${name}`);
      for (const key of [`_${name}`, name]) {
        if (Object.hasOwn(proto, key)) continue;
        Object.defineProperty(
          proto,
          key,
          Object.getOwnPropertyDescriptor(MountedHelpers.prototype, key)!,
        );
        rbClearMethodCache();
      }
    }
  }

  /** @internal */
  private _defaultEnv?: Readonly<RackEnv>;

  draw(block: DrawCallback): void {
    if (!this.disableClearAndFinalize) this.clearBang();
    this.evalBlock(block);
    if (!this.disableClearAndFinalize) this.finalizeBang();
  }

  /** @internal */
  evalBlock(block: DrawCallback): void {
    const mapper = new Mapper(this);
    if (this.defaultScope) {
      mapper.withDefaultScope(this.defaultScope, block);
    } else {
      block.call(mapper);
    }
  }

  append(block: DrawCallback): void {
    this._append.push(block);
  }

  prepend(block: DrawCallback): void {
    this._prepend.push(block);
  }

  finalizeBang(): void {
    if (this._finalized) return;
    for (const blk of this._append) this.evalBlock(blk);
    this._finalized = true;
  }

  clearBang(): void {
    this._finalized = false;
    this.namedRoutes.clear();
    this.set.clear();
    this.formatter.clear();
    this._polymorphicMappings.clear();
    this._defaultEnv = undefined;
    for (const blk of this._prepend) this.evalBlock(blk);
  }

  eagerLoadBang(): void {
    this.router.eagerLoadBang();
    this.routes().each((route) => route.eagerLoadBang());
    this.formatter.eagerLoadBang();
  }

  isEmpty(): boolean {
    return this.routes().isEmpty();
  }

  addRoute(mapping: Mapping, name?: string | null | false): Route {
    if (!(isBlank(name) || String(name).match(/^[_a-z]\w*$/i))) {
      throw new ArgumentError(`Invalid route name: '${name}'`);
    }

    if (name && this.namedRoutes.get(name)) {
      throw new ArgumentError(
        `Invalid route name, already in use: '${name}' \n` +
          "You may have defined two routes with the same name using the `:as` option, or " +
          "you may be overriding a route already defined by a resource with the same naming. " +
          "For the latter, you can restrict the routes created with `resources` as explained here: \n" +
          "https://guides.rubyonrails.org/routing.html#restricting-the-routes-created",
      );
    }
    const route = this.set.addRoute(name || null, mapping);
    if (name) this.namedRoutes.add(name, route);

    if (route.segmentKeys.includes("controller")) {
      deprecator().warn(
        squish(`
          Using a dynamic :controller segment in a route is deprecated and
          will be removed in Rails 9.0.
        `),
      );
    }

    if (route.segmentKeys.includes("action")) {
      deprecator().warn(
        squish(`
          Using a dynamic :action segment in a route is deprecated and
          will be removed in Rails 9.0.
        `),
      );
    }

    return route;
  }

  /** @inventedArm throw — PERMANENT */
  addPolymorphicMapping(
    klass: string,
    options: Record<string, unknown>,
    block: (this: CustomUrlHelperHost, ...args: unknown[]) => object | string | symbol,
  ): void {
    const helper = new CustomUrlHelper(klass, options, function (...args) {
      const target = block.apply(this, args);
      if (!(target instanceof Promise)) return target;
      new Thread(() =>
        target.catch((error: Error) =>
          ActiveSupport.errorReporter.report(error, { handled: true }),
        ),
      );
      throw new ArgumentError(
        "A `resolve` block must answer its URL at once, and this one is async. " +
          "Read the association before the call, or draw a `direct` route and await its helper.",
      );
    });
    this._polymorphicMappings.set(klass, helper as PolymorphicMappingEntry);
  }

  addUrlHelper(
    name: string,
    options: Record<string, unknown>,
    block: (this: CustomUrlHelperHost, ...args: unknown[]) => object | string | symbol,
  ): NamedRouteCollection {
    return this.namedRoutes.addUrlHelper(name, options, block);
  }

  extraKeys(options: Record<string, unknown>, recall: Record<string, unknown> = {}): string[] {
    return this.generateExtras(options, recall)[1];
  }

  /** @internal */
  generate(
    routeName: string | null | undefined,
    options: Record<string, unknown>,
    recall: Record<string, unknown> = {},
    _methodName?: string | null,
  ): RouteWithParams | MissingRoute {
    return new Generator(routeName, options, recall, this).generate();
  }

  isOptimizeRoutesGeneration(): boolean {
    return Object.keys(this.defaultUrlOptions).length === 0;
  }

  findScriptName(options: Record<string, unknown>): string {
    const scriptName = options["scriptName"];
    delete options["scriptName"];
    if (scriptName != null && scriptName !== false) return scriptName as string;
    return this.relativeUrlRoot ?? "";
  }

  pathFor(
    options: Record<string, unknown>,
    routeName: string | null = null,
    reserved: readonly string[] = RouteSet.RESERVED_OPTIONS,
  ): string {
    return this.urlFor(options, routeName, PATH, null, reserved);
  }

  urlFor(
    options: Record<string, unknown> | Hash<string, unknown>,
    routeName: string | null = null,
    urlStrategy: UrlStrategy = UNKNOWN,
    methodName: string | null = null,
    reserved: readonly string[] = RouteSet.RESERVED_OPTIONS,
  ): string {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- options may be a Hash, which merge converts through to_hash; TS 7 narrows through this cast, which typescript-eslint's TS 6 checker reads as unnecessary
    options = merge(this.defaultUrlOptions, options) as Record<string, unknown>;

    let user: unknown = null;
    let password: unknown = null;

    if (
      options["user"] != null &&
      options["user"] !== false &&
      options["password"] != null &&
      options["password"] !== false
    ) {
      user = options["user"];
      delete options["user"];
      password = options["password"];
      delete options["password"];
    }

    const recall = (Object.hasOwn(options, "_recall") ? options["_recall"] : {}) as Record<
      string,
      unknown
    >;
    delete options["_recall"];

    const originalScriptName = options["originalScriptName"] as string | null | undefined;
    delete options["originalScriptName"];
    let scriptName = this.findScriptName(options);

    if (originalScriptName != null && (originalScriptName as unknown) !== false) {
      scriptName = originalScriptName + scriptName;
    }

    /** @perf 2x — PERMANENT */
    const pathOptions: Record<string, unknown> = {};
    for (const key of Object.keys(options)) {
      if (reserved.includes(key)) continue;
      if (key === "__proto__") {
        Object.defineProperty(pathOptions, key, {
          value: options[key],
          writable: true,
          enumerable: true,
          configurable: true,
        });
      } else {
        pathOptions[key] = options[key];
      }
    }

    const routeWithParams = this.generate(routeName, pathOptions, recall);
    let path = routeWithParams.path(methodName);

    const trailingSlash = options["trailingSlash"];
    const format = options["format"];
    if (
      trailingSlash != null &&
      trailingSlash !== false &&
      (format == null || format === false) &&
      !path.endsWith("/")
    ) {
      path += "/";
    }

    const params = routeWithParams.params;

    if (Object.hasOwn(options, "params")) {
      const optParams = options["params"];
      if (rbObjRespondTo(optParams, "toHash")) {
        // eslint-disable-next-line blazetrails/ruby-compat-native-required -- optParams answers to_hash, which update converts through
        update(params, optParams as Record<string, unknown>);
      } else {
        params["params"] = optParams;
      }
    }

    options["path"] = path;
    options["scriptName"] = scriptName;
    options["params"] = params;
    options["user"] = user;
    options["password"] = password;

    return urlStrategy(options);
  }

  urlOptions(): Record<string, unknown> {
    return urlOptionsFn.call(this);
  }

  fullUrlFor(options?: UrlForOptions): string {
    return fullUrlForFn.call(this, options);
  }

  routeFor(name: string, ...args: unknown[]): string {
    return routeForFn.call(this, name, ...args);
  }

  polymorphicUrl(recordOrHashOrArray: PolymorphicArg, options: PolymorphicOptions = {}): string {
    return polymorphicUrlFn.call(this, recordOrHashOrArray, options);
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm throw — PERMANENT
   */
  recognizePathWithRequest(
    req: AdRequest,
    path: string,
    extras: Record<string, unknown>,
    { raiseOnMissing = true }: { raiseOnMissing?: boolean } = {},
  ): Record<string, unknown> | undefined {
    let pathParameters: Record<string, unknown> | undefined;
    this.router.recognize(req, (route, params) => {
      Object.assign(params, extras);
      for (const [key, value] of Object.entries(params)) {
        if (typeof value === "string") {
          params[key] = RFC2396_PARSER.unescape(value);
        }
      }
      req.pathParameters = params;
      const app = route.app as Endpoint;
      const matched = app.matches(req);
      if (typeof matched !== "boolean") {
        throw new ArgumentError(
          `recognize_path cannot await the async constraint on ${rbInspect(path)}`,
        );
      }
      if (matched && app.dispatcher()) {
        try {
          req.controllerClass();
        } catch (e) {
          if (!(e instanceof NameError)) throw e;
          throw new RoutingError(
            `A route matches ${rbInspect(path)}, but references missing controller: ${camelize(
              String(params["controller"]),
            )}Controller`,
          );
        }

        pathParameters = req.pathParameters;
        return true;
      } else if (matched && app.engine()) {
        const engineParameters = (app.rackApp() as { routes(): RouteSet })
          .routes()
          .recognizePathWithRequest(req, path, extras, { raiseOnMissing: false });
        if (engineParameters) {
          pathParameters = engineParameters;
          return true;
        }
      }
    });
    if (pathParameters !== undefined) return pathParameters;

    if (raiseOnMissing) {
      throw new RoutingError(`No route matches ${rbInspect(path)}`);
    }
    return undefined;
  }

  recognizePath(
    path: string | null,
    environment: { method?: string | null; extras?: Record<string, unknown> } = {},
  ): Record<string, unknown> {
    const method = String(environment.method ?? "GET").toUpperCase();
    if (!(path != null && path.includes("://"))) path = Utils.normalizePath(path);
    const extras = environment.extras ?? {};

    let env: RackEnv;
    try {
      env = MockRequest.envFor(path, { ":method": method }) as RackEnv;
    } catch (e) {
      if (!(e instanceof InvalidURIError)) throw e;
      throw new RoutingError(e.message);
    }

    const req = this.makeRequest(env);
    return this.recognizePathWithRequest(req, path, extras)!;
  }

  generateExtras(
    options: Record<string, unknown>,
    recall: Record<string, unknown> = {},
  ): [string, string[]] {
    if (recall != null) {
      options = { ...options, _recall: recall };
    }

    const routeName = options["useRoute"] as string | null | undefined;
    delete options["useRoute"];
    const generator = this.generate(routeName, options, recall);
    const pathInfo = this.pathFor(options, routeName ?? null, []);
    return [kernelURI(pathInfo).path!, Object.keys(except(generator.params, "_recall"))];
  }

  setDefaultUrlOptions(options: { host?: string }): void {
    this.defaultUrlOptions = { ...this.defaultUrlOptions, ...options };
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const req = this.makeRequest(env);
    req.pathInfo = Utils.normalizePath(req.pathInfo);
    return (await this.router.serve(req)) as RackResponse;
  }
}

Routing.RouteSet = RouteSet;
