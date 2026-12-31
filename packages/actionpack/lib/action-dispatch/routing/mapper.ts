import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Redirect, Redirection } from "./redirection.js";
import { Endpoint } from "./endpoint.js";
import { Dispatcher, StaticDispatcher, type DrawCallback, type RouteSet } from "./route-set.js";
import { deprecator } from "../deprecator.js";
import type { DispatchableControllerClass } from "./dispatcher.js";
import type { Request } from "../http/request.js";
import { X_CASCADE } from "../constants.js";
import { Parser } from "../journey/parser.js";
import { Ast, type Node } from "../journey/nodes/node.js";
import { Pattern } from "../journey/path/pattern.js";
import { Route as JourneyRoute } from "../journey/route.js";
import * as ActiveSupport from "@blazetrails/activesupport";
import type { RackEnv, RackResponse } from "@blazetrails/rack";
import {
  camelize,
  callerLocations,
  cattrAccessor,
  extractOptionsBang,
  isBlank,
  isPlainObject,
  isPresent,
  pluralize,
  reverseMergeBang,
  singularize,
  TopLevel,
  underscore,
} from "@blazetrails/activesupport";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Enumerable } from "@blazetrails/ruby-compat/enumerable";
import { slice, rbBlockGivenP, type Block } from "@blazetrails/ruby-compat/hash";
import { extend, include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { loadedFileExports, resolveTsThenJs } from "@blazetrails/ruby-compat/load";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import {
  rbInspect,
  rbFSend,
  rbModMethodDefined,
  rbObjRespondTo,
  rtest,
  rbProcCall,
  rbObjIsProc,
} from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { Thread, rbIterBreakValue } from "@blazetrails/ruby-compat/thread";
import { RFC2396_PARSER } from "@blazetrails/ruby-compat/uri/common";
import { ArgumentError } from "@blazetrails/activemodel";
import { File } from "@blazetrails/ruby-compat/file";
import { keepIf } from "@blazetrails/ruby-compat/hash";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";

export interface RouteConstraints {
  [key: string]: string | RegExp | number | boolean;
}

export type MountableApp =
  | ((env: RackEnv) => RackResponse | Promise<RackResponse>)
  | { call: (env: RackEnv) => RackResponse | Promise<RackResponse> };

type TrailsApp = MountableApp & { railtieName(): string; routes(): RouteSet };

type ConstraintCall = {
  call(requestOrParams: Request & Record<string, unknown>, request: Request): unknown;
};

export type CallableConstraint =
  (ConstraintCall["call"] & ConstraintCall) | { matches(req: Request): unknown } | ConstraintCall;

export interface RouteOptions {
  name?: string | null | false;
  constraints?: RouteConstraints | CallableConstraint;
  defaults?: Record<string, string | null>;
  format?: boolean | string | RegExp;
  as?: string | null | false;
  to?: string | MountableApp | Redirect;
  controller?: string | RegExp;
  action?: string;
  only?: ResourceAction | ResourceAction[] | null;
  except?: ResourceAction | ResourceAction[] | null;
  ip?: string | RegExp;
  redirect?: string | RedirectOptions | RedirectFunction;
  pathNames?: Record<string, string>;
  anchor?: boolean;
  shallow?: boolean | null;
  internal?: boolean;
  on?: string;
  concerns?: string | string[] | null;
  [key: string]: unknown;
}

export type ResourceAction = "index" | "show" | "new" | "create" | "edit" | "update" | "destroy";

export type RedirectFunction = (params: Record<string, string>, request: Request) => string;

export interface RedirectOptions {
  path?: string;
  host?: string;
  subdomain?: string;
  domain?: string;
  status?: number;
}

type MapperCallback = (this: Mapper) => void;
type ConcernBlock = (this: Mapper, options: Record<string, unknown>) => void;
type ConcernCall = { call(mapper: Mapper, options: Record<string, unknown>): void };
type ConcernCallback = ConcernCall["call"] & ConcernCall;
type ConcernCallable = ConcernCallback | ConcernCall;
type MapMethodArg = string | RouteOptions | Record<string, unknown>;
type MapMethodArgs = MapMethodArg[] | [...MapMethodArg[], Block<unknown>];

const RESOURCE_OPTIONS: ReadonlySet<string> = new Set([
  "as",
  "controller",
  "path",
  "only",
  "except",
  "param",
  "concerns",
]);

/** @internal */
export class Resource {
  static defaultActions(apiOnly: boolean | null): ResourceAction[] {
    if (apiOnly) {
      return ["index", "create", "show", "update", "destroy"];
    } else {
      return ["index", "create", "new", "show", "update", "destroy", "edit"];
    }
  }

  controller: string;
  path: string;
  param: string;
  protected _name: string;
  protected _as: string | null | false | undefined;
  protected _options: RouteOptions;
  protected _shallow: boolean;
  protected _apiOnly: boolean | null;
  protected _only: ResourceAction | ResourceAction[] | null;
  protected _except: ResourceAction | ResourceAction[] | null;
  protected _plural: string | undefined;
  protected _singular: string | undefined;

  constructor(
    entities: string,
    apiOnly: boolean | null,
    shallow: boolean,
    { only = null, except = null, ...options }: RouteOptions = {},
  ) {
    if (String(options.param ?? "").includes(":")) {
      throw new ArgumentError(":param option can't contain colons");
    }

    const validActions = (this.constructor as typeof Resource).defaultActions(false);
    const invalidActions = this.invalidOnlyExceptOptions(validActions, { only, except });
    if (isPresent(invalidActions)) {
      const errorPrefix = `Route \`resource${this.isSingleton() ? "" : "s"} :${entities}\``;
      throw new ArgumentError(
        `${errorPrefix} - :only and :except must include only [${validActions.map((a) => `:${a}`).join(", ")}], but also included [${invalidActions.map((a) => `:${a}`).join(", ")}]`,
      );
    }

    this._name = String(entities);
    this.path = String(rtest(options.path) ? options.path : this._name);
    this.controller = String(rtest(options.controller) ? options.controller : this._name);
    this._as = options.as;
    this.param = String(rtest(options.param) ? options.param : "id");
    this._options = options;
    this._shallow = shallow;
    this._apiOnly = apiOnly;
    this._only = only;
    this._except = except;
  }

  defaultActions(): ResourceAction[] {
    return (this.constructor as typeof Resource).defaultActions(this._apiOnly);
  }

  actions(): ResourceAction[] {
    if (this._except != null) {
      const except = rbFArray(this._except) as ResourceAction[];
      return this.availableActions().filter((a) => !except.includes(a));
    } else {
      return this.availableActions();
    }
  }

  availableActions(): ResourceAction[] {
    if (this._only != null) {
      return rbFArray(this._only) as ResourceAction[];
    } else {
      return this.defaultActions();
    }
  }

  name(): string {
    return rtest(this._as) ? this._as : this._name;
  }

  plural(): string {
    return (this._plural ??= String(this.name()));
  }

  singular(): string {
    return (this._singular ??= singularize(String(this.name())));
  }

  memberName(): string {
    return this.singular();
  }

  collectionName(): string {
    return this.singular() === this.plural() ? `${this.plural()}_index` : this.plural();
  }

  resourceScope(): string {
    return this.controller;
  }

  collectionScope(): string {
    return this.path;
  }

  memberScope(): string {
    return `${this.path}/:${this.param}`;
  }

  shallowScope(): string {
    return this.memberScope();
  }

  newScope(newPath: string): string {
    return `${this.path}/${newPath}`;
  }

  nestedParam(): string {
    return `${this.singular()}_${this.param}`;
  }

  nestedScope(): string {
    return `${this.path}/:${this.nestedParam()}`;
  }

  isShallow(): boolean {
    return this._shallow;
  }

  isSingleton(): boolean {
    return false;
  }

  private invalidOnlyExceptOptions(
    validActions: ResourceAction[],
    { only, except }: Pick<RouteOptions, "only" | "except">,
  ): ResourceAction[] {
    const values = [only, except].flat().filter((v) => v != null);
    return [...new Set(values)].filter((a) => !validActions.includes(a));
  }
}

/** @internal */
export class SingletonResource extends Resource {
  static override defaultActions(apiOnly: boolean | null): ResourceAction[] {
    if (apiOnly) {
      return ["show", "create", "update", "destroy"];
    } else {
      return ["show", "create", "update", "destroy", "new", "edit"];
    }
  }

  constructor(
    entities: string,
    apiOnly: boolean | null,
    shallow: boolean,
    options: RouteOptions = {},
  ) {
    super(entities, apiOnly, shallow, options);
    this._as = null;
    this.controller = String(rtest(options.controller) ? options.controller : this.plural());
    this._as = options.as;
  }

  override defaultActions(): ResourceAction[] {
    return (this.constructor as typeof SingletonResource).defaultActions(this._apiOnly);
  }

  override plural(): string {
    return (this._plural ??= pluralize(String(this.name())));
  }

  override singular(): string {
    return (this._singular ??= String(this.name()));
  }

  override memberName(): string {
    return this.singular();
  }

  override collectionName(): string {
    return this.singular();
  }

  override memberScope(): string {
    return this.path;
  }

  override nestedScope(): string {
    return this.path;
  }

  override isSingleton(): boolean {
    return true;
  }
}

/** @internal */
interface RouteSetLike {
  namedRoutes: { get(name: string): unknown; isKey(name: string): boolean };
  urlHelpers(): object;
  addRoute(mapping: Mapping, name?: string | null | false): unknown;
  resourcesPathNames: Record<string, string>;
  drawPaths: Array<string | Pathname>;
  defaultUrlOptions: Record<string, unknown>;
  requestClass(): { prototype: object };
  addUrlHelper: RouteSet["addUrlHelper"];
  addPolymorphicMapping: RouteSet["addPolymorphicMapping"];
  isApiOnly(): boolean | null;
}

/** @internal */
export class Constraints extends Endpoint {
  override app(): unknown {
    return this._app;
  }
  readonly constraints: readonly unknown[];

  static readonly SERVE: ConstraintsStrategy = (app, req) =>
    (app as { serve(req: ConstraintsRequest): unknown }).serve(req);
  static readonly CALL: ConstraintsStrategy = (app, req) => rbProcCall(app, req.env);

  private readonly _strategy: ConstraintsStrategy;
  private readonly _app: unknown;

  constructor(app: unknown, constraints: readonly unknown[], strategy: ConstraintsStrategy) {
    super();
    if (app instanceof Constraints) {
      constraints = [...constraints, ...app.constraints];
      app = app.app();
    }

    this._strategy = strategy;

    this._app = app;
    this.constraints = constraints;
  }

  override dispatcher(): boolean {
    return this._strategy === Constraints.SERVE;
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm then — PERMANENT
   */
  override matches(req: Request): boolean | Promise<boolean> {
    const constraints = this.constraints as ConstraintLike[];
    const read = (
      value: unknown,
      block: (value: unknown) => boolean | Promise<boolean>,
    ): boolean | Promise<boolean> =>
      value != null && typeof (value as PromiseLike<unknown>).then === "function"
        ? Promise.resolve(value).then(block)
        : block(value);
    const all = (index: number): boolean | Promise<boolean> => {
      if (index === constraints.length) return true;
      const constraint = constraints[index];
      return read(rbObjRespondTo(constraint, "matches") && constraint.matches!(req), (matched) => {
        if (matched != null && matched !== false) return all(index + 1);
        return read(
          rbObjRespondTo(constraint, "call") &&
            rbProcCall(constraint, ...this.constraintArgs(constraint, req)),
          (called) => (called != null && called !== false ? all(index + 1) : false),
        );
      });
    };
    return all(0);
  }

  async serve(req: ConstraintsRequest): Promise<unknown> {
    if (!(await this.matches(req as unknown as Request))) {
      return [404, { [X_CASCADE]: "pass" }, []];
    }

    return this._strategy(this._app, req);
  }

  /**
   * @internal
   * @inventedArm length — PERMANENT
   */
  private constraintArgs(constraint: ConstraintLike, request: Request): unknown[] {
    const arity = rbObjRespondTo(constraint, "arity")
      ? constraint.arity!
      : rbObjIsProc(constraint)
        ? constraint.length
        : rbObjMethod(constraint, "call").arity();

    if (arity < 1) {
      return [];
    } else if (arity === 1) {
      return [request];
    } else {
      return [request.pathParameters, request];
    }
  }
}

/** @internal */
interface ConstraintLike {
  arity?: number;
  matches?: (req: Request) => unknown;
  call?: (...args: unknown[]) => unknown;
}

/** @internal */
export type ConstraintsStrategy = (app: unknown, req: ConstraintsRequest) => unknown;

/** @internal */
export interface ConstraintsRequest {
  env: Record<string, unknown>;
}

/** @internal */
interface MappingScopeParams {
  blocks: readonly unknown[];
  constraints: RouteConstraints;
  defaults: Record<string, unknown>;
  module: string | undefined;
  options: Record<string, unknown>;
}

const SEPARATORS = ["/", ".", "?"];

/** @internal */
export class Mapping {
  static readonly ANCHOR_CHARACTERS_REGEX = /^(\\A|\^)|(\\Z|\\z|\$)(?=\n?$)/;
  static readonly OPTIONAL_FORMAT_REGEX = /(?:\(\.:format\)+|\.:format|\/)(?=\n?$)/;

  readonly path: Pattern;
  readonly requirements: Record<string, unknown>;
  readonly defaults: Record<string, unknown>;
  readonly to: unknown;
  readonly defaultController: string | RegExp | undefined;
  readonly defaultAction: string | undefined;
  readonly requiredDefaults: string[];
  readonly ast: Ast;
  readonly scopeOptions: Record<string, unknown>;
  private readonly _set: RouteSetLike | undefined;
  private readonly _blocks: readonly unknown[];
  private readonly _anchor: boolean;
  private readonly _via: readonly string[];
  private readonly _formatted: boolean | string | RegExp | undefined;
  private readonly _internal: boolean | undefined;
  private readonly _conditions: Record<string, unknown>;

  static build(
    scope: Scope,
    set: RouteSetLike | undefined,
    ast: Node,
    controller: string | RegExp | undefined,
    defaultAction: string | undefined,
    to: unknown,
    via: readonly string[],
    formatted: boolean | string | RegExp | undefined,
    optionsConstraints: unknown,
    anchor: boolean,
    internal: boolean | undefined,
    options: Record<string, unknown>,
  ): Mapping {
    const scopeParams: MappingScopeParams = {
      blocks: (scope.get("blocks") as unknown[] | undefined) ?? [],
      constraints: (scope.get("constraints") as RouteConstraints | undefined) ?? {},
      defaults: { ...((scope.get("defaults") as Record<string, unknown> | undefined) ?? {}) },
      module: scope.get("module") as string | undefined,
      options: (scope.get("options") as Record<string, unknown> | undefined) ?? {},
    };

    return new Mapping({
      set,
      ast,
      controller,
      defaultAction,
      to,
      formatted,
      via,
      optionsConstraints,
      anchor,
      scopeParams,
      internal,
      options: { ...scopeParams.options, ...options },
    });
  }

  static checkVia<T>(via: T[]): T[] {
    if (via.length === 0) {
      const msg =
        "You should not use the `match` method in your router without specifying an HTTP method.\n" +
        "If you want to expose your action to both GET and POST, add `via: [:get, :post]` option.\n" +
        "If you want to expose your action to GET, use `get` in the router:\n" +
        '  Instead of: match "controller#action"\n' +
        '  Do: get "controller#action"';
      throw new ArgumentError(msg);
    }
    return via;
  }

  static normalizePath(path: string, format: boolean | string | RegExp | undefined): string {
    path = Mapper.normalizePath(path);

    if (format === true) {
      return `${path}.:format`;
    } else if (Mapping.optionalFormat(path, format)) {
      return `${path}(.:format)`;
    } else {
      return path;
    }
  }

  static optionalFormat(path: string, format: boolean | string | RegExp | undefined): boolean {
    return format !== false && !Mapping.OPTIONAL_FORMAT_REGEX.test(path);
  }

  constructor({
    set,
    ast,
    controller,
    defaultAction,
    to,
    formatted,
    via,
    optionsConstraints,
    anchor,
    scopeParams,
    internal,
    options,
  }: {
    set: RouteSetLike | undefined;
    ast: Node;
    controller: string | RegExp | undefined;
    defaultAction: string | undefined;
    to: unknown;
    formatted: boolean | string | RegExp | undefined;
    via: readonly string[];
    optionsConstraints: unknown;
    anchor: boolean;
    scopeParams: MappingScopeParams;
    internal: boolean | undefined;
    options: Record<string, unknown>;
  }) {
    let defaults = scopeParams.defaults;
    this._set = set;
    this.to = this.intern(to);
    this.defaultController = this.intern(controller);
    this.defaultAction = this.intern(defaultAction);
    this._anchor = anchor;
    this._via = via;
    this._formatted = formatted;
    this._internal = internal;
    this.scopeOptions = scopeParams.options;
    this.ast = new Ast(ast, formatted);

    options = Object.assign(this.ast.wildcardOptions, options);

    options = this.normalizeOptionsBang(options, this.ast.pathParams, scopeParams.module);

    const splitOptions = this.constraints(options, this.ast.pathParams);

    const constraints: Record<string, unknown> = {
      ...scopeParams.constraints,
      ...Object.fromEntries(splitOptions.constraints ?? []),
    };

    if (isPlainObject(optionsConstraints)) {
      defaults = {
        ...Object.fromEntries(
          Object.entries(optionsConstraints).filter(
            ([key, default_]) =>
              Mapper.URL_OPTIONS.includes(key) &&
              (typeof default_ === "string" || Number.isInteger(default_)),
          ),
        ),
        ...defaults,
      };
      this._blocks = scopeParams.blocks;
      Object.assign(constraints, optionsConstraints);
    } else {
      this._blocks = this.blocks(optionsConstraints);
    }

    const [requirements, conditions] = this.splitConstraints(this.ast.pathParams, constraints);
    this.verifyRegexpRequirements(requirements, this.ast.wildcardOptions);

    const formats = this.normalizeFormat(formatted);

    this.requirements = { ...formats.requirements, ...Object.fromEntries(requirements) };
    this._conditions = Object.fromEntries(conditions);
    this.defaults = { ...formats.defaults, ...defaults, ...this.normalizeDefaults(options) };

    if (this.ast.pathParams.includes("action") && !("action" in this.requirements)) {
      if (this.defaults.action == null || this.defaults.action === false) {
        this.defaults.action = "index";
      }
    }

    this.requiredDefaults = (splitOptions.requiredDefaults ?? []).map(([key]) => key);

    this.ast.requirements = this.requirements as Record<string, RegExp>;
    this.path = new Pattern(
      this.ast,
      this.requirements as Record<string, RegExp>,
      Mapping.JOINED_SEPARATORS,
      this._anchor,
    );
  }

  static readonly JOINED_SEPARATORS = SEPARATORS.join("");

  makeRoute(name: string | null, precedence: number): JourneyRoute {
    return new JourneyRoute({
      name,
      app: this.application(),
      path: this.path,
      constraints: this.conditions(),
      requiredDefaults: this.requiredDefaults,
      defaults: this.defaults,
      via: this._via,
      precedence,
      scopeOptions: this.scopeOptions,
      internal: this._internal,
      sourceLocation: this.routeSourceLocation(),
    });
  }

  application(): Endpoint {
    return this.app(this._blocks);
  }

  conditions(): Record<string, unknown> {
    return this.buildConditions(this._conditions, this._set!.requestClass());
  }

  /** @internal */
  private buildConditions(
    currentConditions: Record<string, unknown>,
    requestClass: { prototype: object },
  ): Record<string, unknown> {
    const conditions = { ...currentConditions };

    return keepIf(conditions, (k) => rbModMethodDefined(requestClass, k));
  }

  /** @internal */
  private intern<T>(object: T): T {
    return typeof object === "string" ? object : object;
  }

  /** @internal */
  private normalizeOptionsBang(
    options: Record<string, unknown>,
    pathParams: readonly string[],
    modyoule: string | undefined,
  ): Record<string, unknown> {
    if (pathParams.includes("controller")) {
      if (modyoule) {
        throw new ArgumentError(":controller segment is not allowed within a namespace block");
      }

      if (options.controller == null || options.controller === false) {
        options.controller = /.+?/;
      }
    }

    if (rbObjRespondTo(this.to, "action") || rbObjRespondTo(this.to, "call")) {
      return options;
    } else {
      let controller: string | RegExp | undefined;
      let action: string | undefined;
      if (this.to == null) {
        controller = this.defaultController;
        action = this.defaultAction;
      } else if (typeof this.to === "string" && !SYMBOL.test(this.to)) {
        if (this.to.includes("#")) {
          const toEndpoint = stringSplit(this.to, "#");
          controller = toEndpoint[0];
          action = toEndpoint[1];
        } else {
          controller = this.defaultController;
          action = this.to;
        }
      } else {
        throw new ArgumentError(
          ":to must respond to `action` or `call`, or it must be a String that includes '#', or the controller should be implicit",
        );
      }

      controller = this.addControllerModule(controller, modyoule);

      return Object.assign(options, this.checkControllerAndAction(pathParams, controller, action));
    }
  }

  /** @internal */
  private splitConstraints(
    pathParams: readonly string[],
    constraints: Record<string, unknown>,
  ): [[string, unknown][], [string, unknown][]] {
    const requirements: [string, unknown][] = [];
    const conditions: [string, unknown][] = [];
    for (const [key, requirement] of Object.entries(constraints)) {
      if (pathParams.includes(key) || key === "controller") {
        requirements.push([key, requirement]);
      } else {
        conditions.push([key, requirement]);
      }
    }
    return [requirements, conditions];
  }

  /** @internal */
  private normalizeFormat(formatted: unknown): {
    requirements: Record<string, RegExp>;
    defaults: Record<string, unknown>;
  } {
    if (formatted === true) {
      return { requirements: { format: /.+/ }, defaults: {} };
    } else if (formatted instanceof RegExp) {
      return { requirements: { format: formatted }, defaults: { format: null } };
    } else if (typeof formatted === "string") {
      return { requirements: { format: new RegExp(formatted) }, defaults: { format: formatted } };
    } else {
      return { requirements: {}, defaults: {} };
    }
  }

  /** @internal */
  private verifyRegexpRequirements(
    requirements: [string, unknown][],
    wildcardOptions: Record<string, RegExp>,
  ): void {
    for (const [requirement, regex] of requirements) {
      if (!(regex instanceof RegExp)) continue;

      if (Mapping.ANCHOR_CHARACTERS_REGEX.test(regex.source)) {
        throw new ArgumentError(
          `Regexp anchor characters are not allowed in routing requirements: ${rbInspect(`:${requirement}`)}`,
        );
      }

      if (regex.dotAll) {
        if (Object.hasOwn(wildcardOptions, requirement)) continue;

        throw new ArgumentError(
          `Regexp multiline option is not allowed in routing requirements: ${rbInspect(regex)}`,
        );
      }
    }
  }

  /** @internal */
  private normalizeDefaults(options: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(options).filter(([, default_]) => !(default_ instanceof RegExp)),
    );
  }

  /** @internal */
  private app(blocks: readonly unknown[]): Endpoint {
    if (rbObjRespondTo(this.to, "action")) {
      return new StaticDispatcher(this.to as DispatchableControllerClass);
    } else if (rbObjRespondTo(this.to, "call")) {
      return new Constraints(this.to, blocks, Constraints.CALL);
    } else if (blocks.length > 0) {
      return new Constraints(
        this.dispatcher("controller" in this.defaults),
        blocks,
        Constraints.SERVE,
      );
    } else {
      return this.dispatcher("controller" in this.defaults);
    }
  }

  /** @internal */
  private checkControllerAndAction(
    pathParams: readonly string[],
    controller: string | RegExp | undefined,
    action: string | RegExp | undefined,
  ): Record<string, unknown> {
    const hash = this.checkPart("controller", controller, pathParams, {}, (part) =>
      this.translateController(part, () => {
        let message = `'${part}' is not a supported controller name. This can lead to potential routing problems.`;
        message +=
          " See https://guides.rubyonrails.org/routing.html#specifying-a-controller-to-use";

        throw new ArgumentError(message);
      }),
    );

    return this.checkPart("action", action, pathParams, hash, (part) =>
      part instanceof RegExp ? part : String(part),
    );
  }

  /** @internal */
  private checkPart(
    name: string,
    part: string | RegExp | undefined,
    pathParams: readonly string[],
    hash: Record<string, unknown>,
    block: (part: string | RegExp) => unknown,
  ): Record<string, unknown> {
    if (part != null) {
      hash[name] = block(part);
    } else {
      if (!pathParams.includes(name)) {
        const message = `Missing :${name} key on routes definition, please check your routes.`;
        throw new ArgumentError(message);
      }
    }
    return hash;
  }

  /** @internal */
  private addControllerModule(
    controller: string | RegExp | undefined,
    modyoule: string | undefined,
  ): string | RegExp | undefined {
    if (modyoule && !(controller instanceof RegExp)) {
      if (controller?.startsWith("/")) {
        return controller.slice(1);
      } else {
        return [modyoule, controller].filter((part) => part != null).join("/");
      }
    } else {
      return controller;
    }
  }

  /** @internal */
  private translateController(controller: string | RegExp, block: () => never): string | RegExp {
    if (controller instanceof RegExp) return controller;
    if (/^[a-z_0-9][a-z_0-9/]*$/.test(controller)) return controller;

    return block();
  }

  /** @internal */
  private blocks(callableConstraint: unknown): unknown[] {
    if (!(
      rbObjRespondTo(callableConstraint, "call") || rbObjRespondTo(callableConstraint, "matches")
    )) {
      throw new ArgumentError(
        `Invalid constraint: ${rbInspect(callableConstraint)} must respond to :call or :matches?`,
      );
    }
    return [callableConstraint];
  }

  /** @internal */
  private constraints(
    options: Record<string, unknown>,
    pathParams: readonly string[],
  ): Record<string, [string, unknown][]> {
    const groups: Record<string, [string, unknown][]> = {};
    for (const [key, option] of Object.entries(options)) {
      let group: string;
      if (option instanceof RegExp) {
        group = "constraints";
      } else {
        if (pathParams.includes(key)) {
          group = "pathParams";
        } else {
          group = "requiredDefaults";
        }
      }
      (groups[group] ??= []).push([key, option]);
    }
    return groups;
  }

  /** @internal */
  private dispatcher(raiseOnNameError: boolean): Dispatcher {
    return new Dispatcher(raiseOnNameError);
  }

  /** @internal */
  private routeSourceLocation(): string | null | undefined {
    if (Mapper.routeSourceLocations) {
      const actionDispatchDir = File.dirname(File.dirname(callerLocations(0, 1)[0].path));
      return Thread.eachCallerLocation<string>((location) => {
        if (location.path.startsWith(actionDispatchDir)) return;

        const cleanedPath = Mapper.backtraceCleaner.cleanFrame(location.path);
        if (cleanedPath == null) return;

        rbIterBreakValue(`${cleanedPath}:${location.lineno}`);
      });
    }
  }
}

export type ScopeLevel =
  "resource" | "resources" | "collection" | "member" | "new" | "nested" | "root" | null;

export type ScopeFrameHash = Record<string, unknown>;

export class Scope {
  static readonly OPTIONS: readonly string[] = [
    "path",
    "shallowPath",
    "as",
    "shallowPrefix",
    "module",
    "controller",
    "action",
    "pathNames",
    "constraints",
    "shallow",
    "blocks",
    "defaults",
    "via",
    "format",
    "options",
    "to",
  ];

  static readonly RESOURCE_SCOPES: readonly ScopeLevel[] = ["resource", "resources"];
  static readonly RESOURCE_METHOD_SCOPES: readonly ScopeLevel[] = ["collection", "member", "new"];

  readonly parent: Scope | null;
  readonly scopeLevel: ScopeLevel;
  private readonly hash: ScopeFrameHash;

  constructor(
    hash: ScopeFrameHash,
    parent: Scope | null = Scope.ROOT,
    scopeLevel: ScopeLevel = null,
  ) {
    this.parent = parent;
    this.hash = parent ? { ...parent.frame, ...hash } : hash;
    this.scopeLevel = scopeLevel;
  }

  isNested(): boolean {
    return this.scopeLevel === "nested";
  }

  isNull(): boolean {
    return this.hash == null && this.parent == null;
  }

  isRoot(): boolean {
    return this.parent === Scope.ROOT;
  }

  isResources(): boolean {
    return this.scopeLevel === "resources";
  }

  isResourceMethodScope(): boolean {
    return Scope.RESOURCE_METHOD_SCOPES.includes(this.scopeLevel);
  }

  actionName(
    namePrefix: string | undefined,
    prefix: string | undefined,
    collectionName: string | undefined,
    memberName: string | undefined,
  ): Array<string | undefined> {
    switch (this.scopeLevel) {
      case "nested":
        return [namePrefix, prefix];
      case "collection":
        return [prefix, namePrefix, collectionName];
      case "new":
        return [prefix, "new", namePrefix, memberName];
      case "member":
        return [prefix, namePrefix, memberName];
      case "root":
        return [namePrefix, collectionName, prefix];
      default:
        return [namePrefix, memberName, prefix];
    }
  }

  isResourceScope(): boolean {
    return Scope.RESOURCE_SCOPES.includes(this.scopeLevel);
  }

  options(): readonly string[] {
    return Scope.OPTIONS;
  }

  new(hash: ScopeFrameHash): Scope {
    return new (this.constructor as typeof Scope)(hash, this, this.scopeLevel);
  }

  newLevel(level: ScopeLevel): Scope {
    return new (this.constructor as typeof Scope)(this.frame, this, level);
  }

  get(key: string): unknown {
    return this.frame[key];
  }

  get frame(): ScopeFrameHash {
    return this.hash;
  }

  declare findAll: (block: (node: Scope) => unknown) => Scope[];

  each(block: (node: Scope) => void): void {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    let node: Scope = this;
    while (node !== Scope.ROOT) {
      block(node);
      node = node.parent!;
    }
  }

  static readonly ROOT: Scope = new Scope({}, null);
}

include(Scope, Enumerable);

export class Mapper {
  static BacktraceCleaner: typeof ActiveSupport.BacktraceCleaner = class
    extends ActiveSupport.BacktraceCleaner
  {
    constructor() {
      super();
      this.removeSilencersBang();
      this.addCoreSilencer();
      this.addStdlibSilencer();
    }
  };

  static readonly URL_OPTIONS: readonly string[] = [
    "protocol",
    "subdomain",
    "domain",
    "host",
    "port",
  ];

  declare static routeSourceLocations: boolean;
  declare static backtraceCleaner: ActiveSupport.BacktraceCleaner;

  static {
    cattrAccessor.call(this, "routeSourceLocations", { instanceAccessor: false, default: false });
    cattrAccessor.call(this, "backtraceCleaner", {
      instanceAccessor: false,
      default: new this.BacktraceCleaner(),
    });
  }

  static Scope = Scope;

  static readonly DEFAULT: MapperDefault = Object.freeze({}) as MapperDefault;

  static Resources = { name: "ActionDispatch::Routing::Mapper::Resources" };

  /** @internal */
  _concerns: Map<string, ConcernCallable> = new Map();
  /** @internal */
  _set: RouteSetLike;
  /** @internal */
  _drawPaths: Array<string | Pathname>;
  /** @internal */
  _scope: Scope;

  constructor(set: RouteSetLike) {
    this._set = set;
    this._drawPaths = set.drawPaths;
    this._scope = new Scope({ pathNames: this._set.resourcesPathNames });
  }

  set defaultUrlOptions(options: Record<string, unknown>) {
    this._set.defaultUrlOptions = options;
  }

  get defaultUrlOptions(): Record<string, unknown> {
    return this._set.defaultUrlOptions;
  }

  /**
   * @missingRailsCall assign_deprecated_option — PERMANENT
   * @missingRailsCall assign_deprecated_options — PERMANENT
   */
  get(...pathOrActions: MapMethodArgs): this {
    const block = rbBlockGivenP(pathOrActions.at(-1))
      ? (pathOrActions.pop() as Block<unknown>)
      : undefined;
    const mapping = extractOptionsBang(pathOrActions as MapMethodArg[]);
    this.match(...(pathOrActions as string[]), { ...mapping, via: "GET" }, block!);
    return this;
  }

  /**
   * @missingRailsCall assign_deprecated_option — PERMANENT
   * @missingRailsCall assign_deprecated_options — PERMANENT
   */
  post(...pathOrActions: MapMethodArgs): this {
    const block = rbBlockGivenP(pathOrActions.at(-1))
      ? (pathOrActions.pop() as Block<unknown>)
      : undefined;
    const mapping = extractOptionsBang(pathOrActions as MapMethodArg[]);
    this.match(...(pathOrActions as string[]), { ...mapping, via: "POST" }, block!);
    return this;
  }

  /**
   * @missingRailsCall assign_deprecated_option — PERMANENT
   * @missingRailsCall assign_deprecated_options — PERMANENT
   */
  patch(...pathOrActions: MapMethodArgs): this {
    const block = rbBlockGivenP(pathOrActions.at(-1))
      ? (pathOrActions.pop() as Block<unknown>)
      : undefined;
    const mapping = extractOptionsBang(pathOrActions as MapMethodArg[]);
    this.match(...(pathOrActions as string[]), { ...mapping, via: "PATCH" }, block!);
    return this;
  }

  /**
   * @missingRailsCall assign_deprecated_option — PERMANENT
   * @missingRailsCall assign_deprecated_options — PERMANENT
   */
  put(...pathOrActions: MapMethodArgs): this {
    const block = rbBlockGivenP(pathOrActions.at(-1))
      ? (pathOrActions.pop() as Block<unknown>)
      : undefined;
    const mapping = extractOptionsBang(pathOrActions as MapMethodArg[]);
    this.match(...(pathOrActions as string[]), { ...mapping, via: "PUT" }, block!);
    return this;
  }

  /**
   * @missingRailsCall assign_deprecated_option — PERMANENT
   * @missingRailsCall assign_deprecated_options — PERMANENT
   */
  delete(...pathOrActions: MapMethodArgs): this {
    const block = rbBlockGivenP(pathOrActions.at(-1))
      ? (pathOrActions.pop() as Block<unknown>)
      : undefined;
    const mapping = extractOptionsBang(pathOrActions as MapMethodArg[]);
    this.match(...(pathOrActions as string[]), { ...mapping, via: "DELETE" }, block!);
    return this;
  }

  /**
   * @missingRailsCall assign_deprecated_option — PERMANENT
   * @missingRailsCall assign_deprecated_options — PERMANENT
   */
  options(...pathOrActions: MapMethodArgs): this {
    const block = rbBlockGivenP(pathOrActions.at(-1))
      ? (pathOrActions.pop() as Block<unknown>)
      : undefined;
    const mapping = extractOptionsBang(pathOrActions as MapMethodArg[]);
    this.match(
      ...(pathOrActions as string[]),
      { anchor: false, format: false, ...mapping, via: "OPTIONS" },
      block!,
    );
    return this;
  }

  /**
   * @missingRailsCall assign_deprecated_option — PERMANENT
   * @missingRailsCall assign_deprecated_options — PERMANENT
   */
  connect(...pathOrActions: MapMethodArgs): this {
    const block = rbBlockGivenP(pathOrActions.at(-1))
      ? (pathOrActions.pop() as Block<unknown>)
      : undefined;
    const mapping = extractOptionsBang(pathOrActions as MapMethodArg[]);
    this.match(
      ...(pathOrActions as string[]),
      { anchor: false, format: false, ...mapping, via: ["GET", "CONNECT"] },
      block!,
    );
    return this;
  }

  root(path: string | RouteOptions | null, options: RouteOptions = {}): void {
    if (typeof path === "string") {
      options.to = path;
    } else if (isPlainObject(path) && Object.keys(options).length === 0) {
      options = path;
    } else {
      throw new ArgumentError("must be called with a path and/or options");
    }

    if (this._scope.isResources()) {
      this.withScopeLevel("root", () => {
        this.pathScope(this.parentResource()!.path, () => {
          this.matchRootRoute(options);
        });
      });
    } else {
      this.matchRootRoute(options);
    }
  }

  /**
   * @missingRailsCall assign_deprecated_option — PERMANENT
   * @missingRailsCall assign_deprecated_options — PERMANENT
   */
  resources(...resources: Array<string | RouteOptions | MapperCallback>): this {
    const block = (typeof resources.at(-1) === "function" ? resources.pop() : undefined) as
      MapperCallback | undefined;
    const { concerns = null, ...resourceOptions }: RouteOptions = {
      ...extractOptionsBang(resources),
    };
    let options: RouteOptions = resourceOptions;

    if (
      this.applyCommonBehaviorFor(
        "resources",
        resources as string[],
        { concerns, ...options },
        block,
      )
    ) {
      return this;
    }

    this.withScopeLevel("resources", () => {
      options = this.applyActionOptions("resources", options);
      this.resourceScope(
        new Resource(
          resources.pop() as string,
          this.isApiOnly(),
          this._scope.get("shallow") as boolean,
          options,
        ),
        () => {
          if (block) block.call(this);

          if (concerns) this.concerns(...[concerns].flat());

          this.collection(() => {
            if (this.parentResource()!.actions().includes("index")) this.get(":index");
            if (this.parentResource()!.actions().includes("create")) this.post(":create");
          });

          if (this.parentResource()!.actions().includes("new")) {
            this.new(() => {
              this.get(":new");
            });
          }

          this.setMemberMappingsForResource();
        },
      );
    });

    return this;
  }

  /**
   * @missingRailsCall assign_deprecated_option — PERMANENT
   * @missingRailsCall assign_deprecated_options — PERMANENT
   */
  resource(...resources: Array<string | RouteOptions | MapperCallback>): this {
    const block = (typeof resources.at(-1) === "function" ? resources.pop() : undefined) as
      MapperCallback | undefined;
    const { concerns = null, ...resourceOptions }: RouteOptions = {
      ...extractOptionsBang(resources),
    };
    let options: RouteOptions = resourceOptions;

    if (
      this.applyCommonBehaviorFor(
        "resource",
        resources as string[],
        { concerns, ...options },
        block,
      )
    ) {
      return this;
    }

    this.withScopeLevel("resource", () => {
      options = this.applyActionOptions("resource", options);
      this.resourceScope(
        new SingletonResource(
          resources.pop() as string,
          this.isApiOnly(),
          this._scope.get("shallow") as boolean,
          options,
        ),
        () => {
          if (block) block.call(this);

          if (concerns) this.concerns(...[concerns].flat());

          if (this.parentResource()!.actions().includes("new")) {
            this.new(() => {
              this.get(":new");
            });
          }

          this.setMemberMappingsForResource();

          if (this.parentResource()!.actions().includes("create")) {
            this.collection(() => {
              this.post(":create");
            });
          }
        },
      );
    });

    return this;
  }

  namespace(name: string, block: MapperCallback): void;
  namespace(
    name: string,
    deprecatedOptions: ScopeOptions | null | undefined,
    block: MapperCallback,
  ): void;
  namespace(
    name: string,
    deprecatedOptions: ScopeOptions | null | undefined,
    options: ScopeOptions,
    block: MapperCallback,
  ): void;
  namespace(
    name: string,
    deprecatedOptions: ScopeOptions | MapperCallback | null = null,
    options: ScopeOptions | MapperCallback = {},
    block?: MapperCallback,
  ): void {
    if (typeof deprecatedOptions === "function") {
      [deprecatedOptions, block] = [null, deprecatedOptions];
    } else if (typeof options === "function") {
      [options, block] = [{}, options];
    }
    const cb = block;
    if (!cb) throw new Error("no block given (yield)");
    if (this._scope.isResourceScope()) {
      this.nested(() => this.namespace(name, deprecatedOptions, options as ScopeOptions, cb));
      return;
    }

    const {
      as: _as,
      path: _path,
      shallowPath: _shallowPath,
      shallowPrefix: _shallowPrefix,
      ...rest
    } = options as NamespaceOptions;
    let {
      as = Mapper.DEFAULT,
      path = Mapper.DEFAULT,
      shallowPath = Mapper.DEFAULT,
      shallowPrefix = Mapper.DEFAULT,
    } = options as NamespaceOptions;
    if (isPlainObject(deprecatedOptions)) {
      if (Object.hasOwn(deprecatedOptions, "as")) {
        as = this.assignDeprecatedOption(deprecatedOptions, "as", "namespace")!;
      }
      if (Object.hasOwn(deprecatedOptions, "path")) {
        path = this.assignDeprecatedOption(
          deprecatedOptions as NamespaceOptions,
          "path",
          "namespace",
        )!;
      }
      if (Object.hasOwn(deprecatedOptions, "shallowPath")) {
        shallowPath = this.assignDeprecatedOption(deprecatedOptions, "shallowPath", "namespace")!;
      }
      if (Object.hasOwn(deprecatedOptions, "shallowPrefix")) {
        shallowPrefix = this.assignDeprecatedOption(
          deprecatedOptions,
          "shallowPrefix",
          "namespace",
        )!;
      }
      this.assignDeprecatedOptions(deprecatedOptions, rest, "namespace");
    }

    name = String(name);
    rest.module ??= name;
    if (as === Mapper.DEFAULT) as = name;
    if (path === Mapper.DEFAULT) path = name;
    if (shallowPath === Mapper.DEFAULT) shallowPath = path;
    if (shallowPrefix === Mapper.DEFAULT) shallowPrefix = as;

    this.pathScope(path as string | null, () => {
      this.scope({ ...rest, as, shallowPath, shallowPrefix } as ScopeOptions, cb);
    });
  }

  /**
   * @missingRailsCall assign_deprecated_option — PERMANENT
   * @missingRailsCall assign_deprecated_options — PERMANENT
   */
  scope(...args: Array<string | string[] | ScopeOptions | MapperCallback>): void {
    const cb = args.pop() as MapperCallback;
    const {
      only = null,
      except = null,
      ...options
    }: ScopeOptions = {
      ...extractOptionsBang(args),
    };
    const scope: ScopeFrameHash = {};

    if (args.length > 0) options.path = (args as Array<string | string[]>).flat(Infinity).join("/");
    options.constraints ??= {};

    if (!this.isNestedScope()) {
      if ("path" in options) options.shallowPath ??= options.path as string;
      if ("as" in options) options.shallowPrefix ??= options.as as string | null;
    }

    let block: unknown;
    if (isPlainObject(options.constraints)) {
      const defaults = Object.fromEntries(
        Object.entries(options.constraints).filter(
          ([k, v]) =>
            Mapper.URL_OPTIONS.includes(k) && (typeof v === "string" || Number.isInteger(v)),
        ),
      );

      options.defaults = { ...defaults, ...(options.defaults ?? {}) };
    } else {
      block = options.constraints;
      options.constraints = {};
    }

    if (only != null || except != null) {
      scope.actionOptions = { only, except };
    }

    if ("anchor" in options) {
      throw new ArgumentError("anchor is ignored unless passed to `match`");
    }

    const merges = this as unknown as Record<string, (parent: unknown, child: unknown) => unknown>;
    for (const option of this._scope.options()) {
      let value: unknown = POISON;
      if (option === "blocks") {
        value = block;
      } else if (option === "options") {
        value = options;
      } else if (option in options) {
        value = options[option];
        delete options[option];
      }

      if (value !== POISON) {
        const merge = `merge${option[0].toUpperCase()}${option.slice(1)}Scope`;
        scope[option] = merges[merge](this._scope.get(option), value);
      }
    }

    const previous = this._scope;
    this._scope = this._scope.new(scope);
    try {
      cb.call(this);
    } finally {
      this._scope = previous;
    }
  }

  member<T>(callback: (this: Mapper) => T): T {
    if (!this.isResourceScope()) {
      throw new ArgumentError("can't use member outside resource(s) scope");
    }

    return this.withScopeLevel("member", () => {
      if (this.isShallow()) {
        return this.shallowScope(() => {
          return this.pathScope(this.parentResource()!.memberScope(), () => callback.call(this));
        });
      } else {
        return this.pathScope(this.parentResource()!.memberScope(), () => callback.call(this));
      }
    });
  }

  collection<T>(callback: (this: Mapper) => T): T {
    if (!this.isResourceScope()) {
      throw new ArgumentError("can't use collection outside resource(s) scope");
    }

    return this.withScopeLevel("collection", () => {
      return this.pathScope(this.parentResource()!.collectionScope(), () => callback.call(this));
    });
  }

  nested(callback: MapperCallback): void {
    if (!this.isResourceScope()) {
      throw new ArgumentError("can't use nested outside resource(s) scope");
    }

    this.withScopeLevel("nested", () => {
      if (this.isShallow() && this.shallowNestingDepth() >= 1) {
        this.shallowScope(() => {
          this.pathScope(this.parentResource()!.nestedScope(), () => {
            this.scope(this.nestedOptions(), callback);
          });
        });
      } else {
        this.pathScope(this.parentResource()!.nestedScope(), () => {
          this.scope(this.nestedOptions(), callback);
        });
      }
    });
  }

  new(callback: MapperCallback): void {
    if (!this.isResourceScope()) {
      throw new ArgumentError("can't use new outside resource(s) scope");
    }

    this.withScopeLevel("new", () => {
      this.pathScope(this.parentResource()!.newScope(this.actionPath("new")), () =>
        callback.call(this),
      );
    });
  }

  shallow(callback: MapperCallback): void {
    const previous = this._scope;
    this._scope = this._scope.new({ shallow: true });
    try {
      callback.call(this);
    } finally {
      this._scope = previous;
    }
  }

  /**
   * @missingRailsCall read — PERMANENT
   * @missingRailsCall exist? — PERMANENT
   * @inventedArm resolveTsThenJs — PERMANENT
   */
  draw(name: string): void {
    const path = this._drawPaths.find(
      (_path) => loadedFileExports(resolveTsThenJs(`${_path}/${name}.ts`)) !== undefined,
    );

    if (path == null) {
      let msg =
        `Your router tried to #draw the external file ${name}.ts,\n` +
        "but the file was not found in:\n\n";
      msg += this._drawPaths.map((_path) => ` * ${_path}`).join("\n");
      throw new ArgumentError(msg);
    }

    const routePath = resolveTsThenJs(`${path}/${name}.ts`);
    const { drawRoutes } = loadedFileExports(routePath)!;
    (drawRoutes as DrawCallback | undefined)?.call(this);
  }

  /** @internal */
  setMemberMappingsForResource(): void {
    this.member(() => {
      if (this.parentResource()!.actions().includes("edit")) this.get(":edit");
      if (this.parentResource()!.actions().includes("show")) this.get(":show");
      if (this.parentResource()!.actions().includes("update")) {
        this.patch(":update");
        this.put(":update");
      }
      if (this.parentResource()!.actions().includes("destroy")) this.delete(":destroy");
    });
  }

  constraints(
    constraints: RouteOptions["constraints"] | MapperCallback = {},
    block?: MapperCallback,
  ): void {
    if (block === undefined) {
      block = constraints as MapperCallback;
      constraints = {};
    }
    this.scope({ constraints }, block);
  }

  concern(name: string, callable: ConcernCallable | null = null, block?: ConcernBlock): void {
    callable ??= (mapper, options) => block!.call(mapper, options);
    this._concerns.set(name, callable);
  }

  concerns(...args: Array<string | string[] | Record<string, unknown>>): void {
    const options = extractOptionsBang(args);
    for (const name of args.flat(Infinity) as string[]) {
      const concern = this._concerns.get(name);
      if (concern != null) {
        rbProcCall(concern, this, options);
      } else {
        throw new ArgumentError(`No concern named ${name} was found!`);
      }
    }
  }

  declare redirect: typeof Redirection.redirect;

  match(...pathOrActions: MapMethodArgs): void {
    if (
      pathOrActions.length > 0 &&
      (pathOrActions.at(-1) === undefined || rbBlockGivenP(pathOrActions.at(-1)))
    ) {
      pathOrActions.pop();
    }
    const options = extractOptionsBang(pathOrActions as MapMethodArg[]) as MatchOptions;
    let { to = null, controller = null, action = null } = options;
    const {
      to: _to,
      controller: _controller,
      action: _action,
      as = Mapper.DEFAULT,
      via = null,
      on = null,
      defaults = null,
      constraints = null,
      anchor = null,
      format = null,
      path = null,
      internal = null,
      ...mapping
    } = options;

    if (pathOrActions.length > 1) {
      throw new ArgumentError(`Wrong number of arguments (expect 1, got ${pathOrActions.length})`);
    }

    if (pathOrActions.length === 0 && Object.keys(mapping).length > 0) {
      const [hashPath, hashTo] = Object.entries(mapping).find(([key, _]) => !isSymbol(key)) ?? [];
      if (hashPath == null) {
        throw new ArgumentError("Route path not specified");
      } else {
        delete mapping[hashPath];
      }

      if (hashPath != null) {
        pathOrActions.push(hashPath);
        if (isSymbol(hashTo)) {
          action ??= symbolToS(hashTo);
        } else if (typeof hashTo === "string") {
          if (hashTo.includes("#")) {
            to ??= hashTo;
          } else {
            controller ??= hashTo;
          }
        } else {
          to ??= hashTo as string | MountableApp | Redirect;
        }
      }
    }

    for (const pathOrAction of pathOrActions as string[]) {
      if (defaults != null) {
        this.defaults(defaults, () =>
          this.mapMatch(pathOrAction, {
            as,
            via,
            to,
            controller,
            action,
            on,
            constraints,
            anchor,
            format,
            path,
            internal,
            mapping,
          }),
        );
      } else {
        this.mapMatch(pathOrAction, {
          as,
          via,
          to,
          controller,
          action,
          on,
          constraints,
          anchor,
          format,
          path,
          internal,
          mapping,
        });
      }
    }
  }

  controller(controller: string, callback: MapperCallback): void {
    const previous = this._scope;
    this._scope = this._scope.new({ controller });
    try {
      callback.call(this);
    } finally {
      this._scope = previous;
    }
  }

  defaults(defaults: Record<string, unknown>, callback: MapperCallback): void {
    const previous = this._scope;
    const merged = this.mergeDefaultsScope(
      this._scope.get("defaults") as Record<string, string> | undefined,
      defaults,
    );
    this._scope = this._scope.new({ defaults: merged });
    try {
      callback.call(this);
    } finally {
      this._scope = previous;
    }
  }

  mount(
    app?: MountableApp | null,
    deprecatedOptions?: MountOptions | null,
    options?: MountOptions,
  ): this;
  mount(app: Map<unknown, unknown>): this;
  mount(
    app: MountableApp | Map<unknown, unknown> | null = null,
    deprecatedOptions: MountOptions | null = null,
    options: MountOptions = {},
  ): this {
    let hashMapping: [unknown, unknown][] = [];
    if (app instanceof Map) {
      hashMapping = [...app];
      options = Object.fromEntries(hashMapping.filter(([key]) => typeof key === "string"));
      app = null;
    }
    let {
      as = Mapper.DEFAULT,
      via = null,
      at = null,
      defaults = null,
      constraints = null,
      anchor = false,
      format = false,
      path = null,
      internal = null,
      // eslint-disable-next-line prefer-const
      ...mapping
    } = options;
    if (isPlainObject(deprecatedOptions)) {
      if (Object.hasOwn(deprecatedOptions, "as")) {
        as = this.assignDeprecatedOption(deprecatedOptions, "as", "mount") ?? null;
      }
      if (via == null || via === false) {
        via = this.assignDeprecatedOption(deprecatedOptions, "via", "mount") ?? null;
      }
      at ??= this.assignDeprecatedOption(deprecatedOptions, "at", "mount") ?? null;
      defaults ??= this.assignDeprecatedOption(deprecatedOptions, "defaults", "mount") ?? null;
      constraints ??=
        this.assignDeprecatedOption(deprecatedOptions, "constraints", "mount") ?? null;
      if (Object.hasOwn(deprecatedOptions, "anchor")) {
        anchor = this.assignDeprecatedOption(deprecatedOptions, "anchor", "mount")!;
      }
      if (Object.hasOwn(deprecatedOptions, "format")) {
        format = this.assignDeprecatedOption(deprecatedOptions, "format", "mount")!;
      }
      path ??= this.assignDeprecatedOption(deprecatedOptions, "path", "mount") ?? null;
      if (internal == null || internal === false) {
        internal = this.assignDeprecatedOption(deprecatedOptions, "internal", "mount") ?? null;
      }
      this.assignDeprecatedOptions(deprecatedOptions, mapping, "mount");
    }

    let pathOrAction = at;

    if (app == null) {
      const [hashApp, hashPath] = hashMapping.find(([key, _]) => rbObjRespondTo(key, "call")) ?? [];

      app ??= hashApp as MountableApp;
      pathOrAction ??= hashPath as string;
    }

    if (!rbObjRespondTo(app, "call")) {
      throw new ArgumentError("A rack application must be specified");
    }
    if (pathOrAction == null) {
      throw new ArgumentError(
        "Must be called with mount point\n\n" +
          '  mount SomeRackApp, at: "some_route"\n' +
          "  or\n" +
          '  mount(SomeRackApp => "some_route")\n',
      );
    }

    const trailsApp = this.isTrailsApp(app);
    if (as === Mapper.DEFAULT) as = this.appName(app, trailsApp) ?? null;

    const targetAs = this.nameForAction(as, pathOrAction);
    if (via == null || via === false) via = ":all";

    this.match(pathOrAction, {
      to: app,
      as,
      via,
      defaults,
      constraints,
      anchor,
      format,
      path,
      internal,
      ...mapping,
    });

    if (trailsApp) this.defineGeneratePrefix(app as TrailsApp, targetAs!);
    return this;
  }

  /** @internal */
  private assignDeprecatedOption<T extends object, K extends keyof T & string>(
    deprecatedOptions: T,
    key: K,
    methodName: string,
  ): T[K] | undefined {
    if (Object.hasOwn(deprecatedOptions, key)) {
      deprecator().warn(
        `${methodName} received a hash argument ${key}. Please use a keyword instead. Support to hash argument will be removed in Rails 8.2.`,
      );
      const value = deprecatedOptions[key];
      delete deprecatedOptions[key];
      return value;
    }
    return undefined;
  }

  /** @internal */
  private assignDeprecatedOptions(
    deprecatedOptions: object,
    options: object,
    methodName: string,
  ): void {
    for (const [key, value] of Object.entries(deprecatedOptions)) {
      deprecator().warn(
        `${methodName} received a hash argument ${key}. Please use a keyword instead. Support to hash argument will be removed in Rails 8.2.`,
      );
      Object.assign(options, { [key]: value });
    }
  }

  /** @internal */
  isTrailsApp(app: unknown): app is TrailsApp {
    return (
      typeof app === "function" &&
      Object.getOwnPropertyDescriptor(app, "prototype")?.writable === false &&
      app.prototype instanceof TopLevel.Trails!.Trailtie
    );
  }

  /** @internal */
  appName(app: unknown, trailsApp: boolean): string | undefined {
    if (trailsApp) {
      return (app as TrailsApp).railtieName();
    } else if (
      typeof app === "function" &&
      Object.getOwnPropertyDescriptor(app, "prototype")?.writable === false
    ) {
      const className = app.name;
      return underscore(className).replace(/\//g, "_");
    }
    return undefined;
  }

  /** @internal */
  defineGeneratePrefix(app: TrailsApp, name: string): void {
    const _route = this._set.namedRoutes.get(name) as JourneyRoute;
    const _routes = this._set;
    const _urlHelpers = this._set.urlHelpers();

    const scriptNamer = (options: Record<string, unknown>): string => {
      const prefixOptions = slice(options, ..._route.segmentKeys);
      if (options.originalScriptName != null && options.originalScriptName !== false) {
        prefixOptions.scriptName = "";
      }

      if (options._recall != null && options._recall !== false) {
        reverseMergeBang(
          prefixOptions,
          slice(options._recall as Record<string, unknown>, ..._route.segmentKeys),
        );
      }

      _route.segmentKeys.forEach((k) => delete options[k]);
      return rbFSend(_urlHelpers, camelize(`${name}_path`, "lower"), prefixOptions) as string;
    };

    app.routes().defineMountedHelper(name, scriptNamer);

    const findScriptName = function (this: RouteSet, options: Record<string, unknown>): string {
      if ("scriptName" in options && isPresent(options.scriptName)) {
        return rbCallSuper(this, findScriptName, options) as string;
      } else {
        return scriptNamer(options);
      }
    };
    extend(app.routes(), { isOptimizeRoutesGeneration: () => false, findScriptName });
  }

  /** @internal */
  mapMatch(
    pathOrAction: string,
    {
      constraints = null,
      anchor = null,
      format = null,
      path = null,
      as = Mapper.DEFAULT,
      via = null,
      to = null,
      controller = null,
      action = null,
      on = null,
      internal = null,
      mapping = null,
    }: MapMatchOptions,
  ): this {
    if (on != null && (on as unknown) !== false && !VALID_ON_OPTIONS.has(on)) {
      throw new ArgumentError(`Unknown scope :${on} given to :on`);
    }

    if (this._scope.get("to")) {
      to ??= this._scope.get("to") as string;
    }

    if (this._scope.get("controller") && this._scope.get("action")) {
      to ??= `${this._scope.get("controller") as string}#${this._scope.get("action") as string}`;
    }

    controller ??= this._scope.get("controller") as string | null;
    const checkedVia = Mapping.checkVia(
      rbFArray(via ?? (this._scope.get("via") as string | string[] | undefined)) as string[],
    );
    if (format == null) format ??= this._scope.get("format") as boolean | string | RegExp | null;
    if (anchor == null) anchor ??= true;
    constraints ??= {};

    if (!SYMBOL.test(pathOrAction)) {
      if (pathOrAction != null && path != null) {
        throw new ArgumentError(
          "Ambiguous route definition. Both :path and the route path were specified as strings.",
        );
      }
      path = pathOrAction;
      to = this.getToFromPath(pathOrAction, to ?? undefined, action ?? undefined) ?? null;
      this.decomposedMatch(
        path,
        controller ?? undefined,
        as,
        action ?? undefined,
        path,
        to ?? undefined,
        checkedVia,
        format ?? undefined,
        anchor,
        constraints,
        internal ?? undefined,
        mapping,
        on,
      );
    } else {
      this.decomposedMatch(
        pathOrAction,
        controller ?? undefined,
        as,
        action ?? undefined,
        path ?? undefined,
        to ?? undefined,
        checkedVia,
        format ?? undefined,
        anchor,
        constraints,
        internal ?? undefined,
        mapping,
        on,
      );
    }

    return this;
  }

  /** @internal */
  getToFromPath<T extends string | MountableApp | Redirect | undefined>(
    path: string,
    to: T,
    action: string | undefined,
  ): T | string | undefined {
    if (to || action) return to;
    const pathWithoutFormat = path.replace(/\(\.:format\)$/, "");
    if (this.isUsingMatchShorthand(pathWithoutFormat)) {
      return pathWithoutFormat
        .replace(/^\//, "")
        .replace(/\/([^/]*)$/, "#$1")
        .replace(/-/g, "_");
    }
    return undefined;
  }

  /** @internal */
  isUsingMatchShorthand(path: string): boolean {
    return /^\/?[-\w]+\/[-\w/]+$/.test(path);
  }

  /** @internal */
  decomposedMatch(
    path: string,
    controller: string | RegExp | undefined,
    as: MapperAs,
    action: string | undefined,
    _path: string | undefined,
    to: string | MountableApp | Redirect | undefined,
    via: string[],
    formatted: boolean | string | RegExp | undefined,
    anchor: boolean,
    optionsConstraints: RouteOptions["constraints"],
    internal: boolean | undefined,
    optionsMapping: Record<string, unknown> | null,
    on: string | null = null,
  ): void {
    const recurse = () =>
      this.decomposedMatch(
        path,
        controller,
        as,
        action,
        _path,
        to,
        via,
        formatted,
        anchor,
        optionsConstraints,
        internal,
        optionsMapping,
      );
    if (on != null && (on as unknown) !== false) {
      rbFSend(this, on, recurse);
    } else {
      switch (this._scope.scopeLevel) {
        case "resources":
          this.nested(recurse);
          break;
        case "resource":
          this.member(recurse);
          break;
        default:
          this.addRoute(
            path,
            controller,
            as,
            action,
            _path,
            to,
            via,
            formatted,
            anchor,
            optionsConstraints,
            internal,
            optionsMapping,
          );
      }
    }
  }

  /** @internal */
  matchRootRoute(options: RouteOptions & { via?: string | string[] } = {}): void {
    this.match("/", { as: "root", via: "GET", ...options });
  }

  direct(
    name: string,
    options: Record<string, unknown> = {},
    block: Parameters<RouteSet["addUrlHelper"]>[2],
  ): void {
    if (!this._scope.isRoot()) {
      throw new RuntimeError("The direct method can't be used inside a routes scope block");
    }

    this._set.addUrlHelper(name, options, block);
  }

  resolve(
    ...args: unknown[] | [...unknown[], Parameters<RouteSet["addPolymorphicMapping"]>[2]]
  ): void {
    if (!this._scope.isRoot()) {
      throw new RuntimeError("The resolve method can't be used inside a routes scope block");
    }

    const block = (typeof args.at(-1) === "function" ? args.pop() : undefined) as Parameters<
      RouteSet["addPolymorphicMapping"]
    >[2];
    const options = extractOptionsBang(args);
    args = args.flat(1);

    for (const klass of args as string[]) {
      this._set.addPolymorphicMapping(klass, options, block);
    }
  }

  private addRoute(
    action: string | undefined,
    controller: string | RegExp | undefined,
    as: MapperAs,
    optionsAction: string | undefined,
    _path: string | undefined,
    to: string | MountableApp | Redirect | undefined,
    via: string[],
    formatted: boolean | string | RegExp | undefined,
    anchor: boolean,
    optionsConstraints: RouteOptions["constraints"],
    internal: boolean | undefined,
    optionsMapping: Record<string, unknown> | null,
  ): void {
    let path = this.pathForAction(action!, _path);
    if (isBlank(path)) throw new ArgumentError("path is required");

    action = SYMBOL.test(action!) ? symbolToS(action!) : String(action);

    let defaultAction: string | undefined =
      optionsAction ?? (this._scope.get("action") as string | undefined);

    if (/^[\w\-/]+$/.test(action)) {
      if (
        !action.includes("/") &&
        (defaultAction == null || (defaultAction as unknown) === false)
      ) {
        defaultAction = action.replace(/-/g, "_");
      }
    } else {
      action = undefined;
    }

    if (as != null && as !== false) as = this.nameForAction(as, action) ?? null;
    path = Mapping.normalizePath(RFC2396_PARSER.escape(path), formatted);
    const ast = Parser.parse(path)!;

    const mapping = Mapping.build(
      this._scope,
      this._set,
      ast,
      controller,
      defaultAction,
      to,
      via,
      formatted,
      optionsConstraints,
      anchor,
      internal,
      { ...optionsMapping },
    );
    this._set.addRoute(mapping, as);
  }

  private isShallow(): boolean {
    return !this.parentResource()!.isSingleton() && this._scope.get("shallow") === true;
  }

  /** @internal */
  static normalizePath(path: string): string {
    let result = "/" + path.replace(/\/+/g, "/").replace(/^\/+|\/+$/g, "");
    result = result.replace(/\/(\(+)\/?/g, "$1/");
    if (/^(\(+[^)]+\))(\(+\/:[^)]+\))*$/.test(result)) {
      result = result.replace(/^(\(+)\//, "/$1");
    }
    return result;
  }

  /** @internal */
  static normalizeName(name: string): string {
    return Mapper.normalizePath(name).slice(1).replace(/\//g, "_");
  }

  /** @internal */
  mergePathScope(parent: string | undefined, child: string | null): string {
    return Mapper.normalizePath(`${parent ?? ""}/${child ?? ""}`);
  }

  /** @internal */
  mergeShallowPathScope(parent: string | undefined, child: string | null): string {
    return Mapper.normalizePath(`${parent ?? ""}/${child ?? ""}`);
  }

  /** @internal */
  mergeAsScope(parent: string | undefined, child: string | null): string | null {
    return parent ? `${parent}_${child ?? ""}` : child;
  }

  /** @internal */
  mergeShallowPrefixScope(parent: string | undefined, child: string | null): string | null {
    return parent ? `${parent}_${child ?? ""}` : child;
  }

  /** @internal */
  mergeModuleScope(parent: string | undefined, child: string): string {
    return parent ? `${parent}/${child}` : child;
  }

  /** @internal */
  mergeControllerScope(_parent: string | undefined, child: string): string {
    return child;
  }

  /** @internal */
  mergeActionScope(_parent: string | undefined, child: string): string {
    return child;
  }

  /** @internal */
  mergeViaScope(_parent: unknown, child: string | string[]): string | string[] {
    return child;
  }

  /** @internal */
  mergeFormatScope(_parent: unknown, child: unknown): unknown {
    return child;
  }

  /** @internal */
  mergePathNamesScope(
    parent: Record<string, string> | undefined,
    child: Record<string, string>,
  ): Record<string, string> {
    return this.mergeOptionsScope(parent, child);
  }

  /** @internal */
  mergeConstraintsScope(
    parent: RouteConstraints | undefined,
    child: RouteConstraints,
  ): RouteConstraints {
    return this.mergeOptionsScope(parent, child);
  }

  /** @internal */
  mergeDefaultsScope<T extends Record<string, unknown>>(parent: T | undefined, child: T): T {
    return this.mergeOptionsScope(parent, child);
  }

  /** @internal */
  mergeBlocksScope(parent: unknown[] | undefined, child: unknown): unknown[] {
    const merged = parent ? [...parent] : [];
    if (child) merged.push(child);
    return merged;
  }

  /** @internal */
  mergeOptionsScope<T extends Record<string, unknown>>(parent: T | undefined, child: T): T {
    return { ...(parent || {}), ...child };
  }

  /** @internal */
  mergeShallowScope(_parent: unknown, child: unknown): boolean {
    return child ? true : false;
  }

  /** @internal */
  mergeToScope(_parent: unknown, child: unknown): unknown {
    return child;
  }

  /** @internal */
  isActionOptions(options: RouteOptions): boolean {
    return Boolean(options.only || options.except);
  }

  /** @internal */
  applicableActionsFor(method: "resource" | "resources"): ResourceAction[] {
    switch (method) {
      case "resource":
        return SingletonResource.defaultActions(this.isApiOnly());
      case "resources":
        return Resource.defaultActions(this.isApiOnly());
    }
  }

  /** @internal */
  isResourceScope(): boolean {
    return this._scope.isResourceScope();
  }

  /** @internal */
  isNestedScope(): boolean {
    return this._scope.isNested();
  }

  /** @internal */
  isCanonicalAction(action: string): boolean {
    return (
      this.isResourceMethodScope() &&
      CANONICAL_ACTIONS.includes(SYMBOL.test(action) ? symbolToS(action) : action)
    );
  }

  /** @internal */
  isParamConstraint(): boolean {
    const constraints = this._scope.get("constraints") as RouteConstraints | undefined;
    return constraints?.[this.parentResource()!.param] instanceof RegExp;
  }

  /** @internal */
  paramConstraint(): RouteConstraints[string] {
    return (this._scope.get("constraints") as RouteConstraints)[this.parentResource()!.param];
  }

  /** @internal */
  shallowNestingDepth(): number {
    return this._scope
      .findAll((node) => node.frame.scopeLevelResource)
      .filter((node) => (node.frame.scopeLevelResource as Resource).isShallow()).length;
  }

  /** @internal */
  pathForAction(action: string, path: string | undefined): string {
    const prefix = (this._scope.get("path") as string | undefined) ?? "";
    if (path != null) return `${prefix}/${path}`;
    if (this.isCanonicalAction(action)) {
      return prefix;
    } else {
      const actionPath = this.actionPath(action);
      return `${prefix}/${SYMBOL.test(actionPath) ? symbolToS(actionPath) : actionPath}`;
    }
  }

  /** @internal */
  prefixNameForAction(as: MapperAs | undefined, action: string | undefined): string | undefined {
    let prefix: string | undefined;
    if (as != null && as !== false && as !== Mapper.DEFAULT) prefix = as as string;
    else if (action && !this.isCanonicalAction(action)) prefix = action;
    if (prefix && prefix !== "/" && prefix.length > 0) {
      return Mapper.normalizeName(prefix.replace(/-/g, "_"));
    }
    return undefined;
  }

  /** @internal */
  nameForAction(as: MapperAs | undefined, action: string | undefined): string | undefined {
    const prefix = this.prefixNameForAction(as, action);
    const namePrefix = this._scope.get("as") as string | undefined;
    let collectionName: string | undefined;
    let memberName: string | undefined;

    if (this.parentResource()) {
      if (as === Mapper.DEFAULT && action == null) return undefined;

      collectionName = this.parentResource()!.collectionName();
      memberName = this.parentResource()!.memberName();
    }

    const actionName = this._scope.actionName(namePrefix, prefix, collectionName, memberName);
    const candidate = actionName.filter((p): p is string => isPresent(p)).join("_");
    if (!candidate) return undefined;
    if (as === Mapper.DEFAULT) {
      if (!/^[_a-z]/i.test(candidate) || this.hasNamedRoute(candidate)) return undefined;
    }
    return candidate;
  }

  /** @internal */
  hasNamedRoute(name: string): boolean {
    return this._set.namedRoutes.isKey(name);
  }

  /** @internal */
  withScopeLevel<T>(kind: ScopeLevel, fn: () => T): T {
    const previous = this._scope;
    this._scope = this._scope.newLevel(kind);
    try {
      return fn();
    } finally {
      this._scope = previous;
    }
  }

  /** @internal */
  pathScope<T>(path: string | null, fn: () => T): T {
    const previous = this._scope;
    const merged = this.mergePathScope(this._scope.get("path") as string | undefined, path);
    this._scope = this._scope.new({ path: merged });
    try {
      return fn();
    } finally {
      this._scope = previous;
    }
  }

  /** @internal */
  resourceScope<T>(resource: Resource, fn: () => T): T {
    const before = this._scope;
    this._scope = this._scope.new({ scopeLevelResource: resource });
    this._scope = this._scope.new({ controller: resource.resourceScope() });
    try {
      return fn();
    } finally {
      this._scope = before;
    }
  }

  /** @internal */
  shallowScope<T>(fn: () => T): T {
    const previous = this._scope;
    this._scope = this._scope.new({
      as: this._scope.get("shallowPrefix"),
      path: this._scope.get("shallowPath"),
    });
    try {
      return fn();
    } finally {
      this._scope = previous;
    }
  }

  /** @internal */
  withDefaultScope(scope: ScopeOptions, block: DrawCallback): void {
    this.scope(scope, () => {
      block.call(this);
    });
  }

  /** @internal */
  parentResource(): Resource | undefined {
    return this._scope.get("scopeLevelResource") as Resource | undefined;
  }

  /** @internal */
  isResourceMethodScope(): boolean {
    return this._scope.isResourceMethodScope();
  }

  /** @internal */
  isNestedScopeLevel(): boolean {
    return this._scope.isNested();
  }

  /** @internal */
  isApiOnly(): boolean | null {
    return this._set.isApiOnly();
  }

  /** @internal */
  resourcesPathNames(options: Record<string, string>): Record<string, string> {
    return Object.assign(this._scope.get("pathNames") as Record<string, string>, options);
  }

  /** @internal */
  actionPath(name: string): string {
    const pathNames = (this._scope.get("pathNames") as Record<string, string> | undefined) ?? {};
    return pathNames[SYMBOL.test(name) ? symbolToS(name) : name] ?? name;
  }

  /** @internal */
  nestedOptions(): ScopeOptions {
    const options: ScopeOptions = { as: this.parentResource()!.memberName() };
    if (this.isParamConstraint()) {
      options.constraints = {
        [this.parentResource()!.nestedParam()]: this.paramConstraint(),
      };
    }

    return options;
  }

  /** @internal */
  scopeActionOptions(method: "resource" | "resources"): RouteOptions {
    const stored = this._scope.get("actionOptions") as RouteOptions | undefined;
    if (!stored) return {};
    const actions = this.applicableActionsFor(method);
    const result: RouteOptions = { ...stored };
    if (stored.only) {
      const only = Array.isArray(stored.only) ? stored.only : [stored.only];
      result.only = [...new Set(only.filter((a) => actions.includes(a)))];
    }
    if (stored.except) {
      const except = Array.isArray(stored.except) ? stored.except : [stored.except];
      result.except = [...new Set(except.filter((a) => actions.includes(a)))];
    }
    return result;
  }

  /** @internal */
  applyActionOptions(method: "resource" | "resources", options: RouteOptions): RouteOptions {
    if (this.isActionOptions(options)) return options;
    return { ...options, ...this.scopeActionOptions(method) };
  }

  /** @internal */
  applyCommonBehaviorFor(
    method: "resource" | "resources",
    resources: string[],
    { shallow = null, ...options }: RouteOptions,
    block: MapperCallback | undefined,
  ): boolean {
    const self = this as unknown as Record<string, (...a: unknown[]) => unknown>;
    const blockArg = block ? [block] : [];

    if (resources.length > 1) {
      for (const r of resources) self[method](r, { shallow, ...options }, ...blockArg);
      return true;
    }
    if (shallow) {
      this.shallow(() => self[method](resources.pop()!, options, ...blockArg));
      return true;
    }
    if (this.isResourceScope()) {
      this.nested(() => self[method](resources.pop()!, { shallow, ...options }, ...blockArg));
      return true;
    }

    const constraints = (options.constraints ?? {}) as RouteConstraints;
    let pulledAny = false;
    for (const k of Object.keys(options) as Array<keyof RouteOptions>) {
      const v = options[k];
      if (v instanceof RegExp) {
        constraints[k as string] = v;
        delete options[k];
        pulledAny = true;
      }
    }
    if (pulledAny) options.constraints = constraints;

    const scopeOptions: ScopeOptions & Record<string, unknown> = {};
    for (const k of Object.keys(options) as Array<keyof RouteOptions>) {
      if (!RESOURCE_OPTIONS.has(k as string)) {
        (scopeOptions as Record<string, unknown>)[k as string] = options[k];
        delete options[k];
      }
    }
    if (shallow != null) (scopeOptions as RouteOptions).shallow = shallow;

    if (Object.keys(scopeOptions).length > 0) {
      this.scope(scopeOptions, () => self[method](resources.pop()!, options, ...blockArg));
      return true;
    }
    return false;
  }
}

const CANONICAL_ACTIONS = ["index", "create", "new", "show", "update", "destroy"];

const POISON = {};

/** @noRailsEquivalent PERMANENT */
const SYMBOL = /^:\w+[?!=]?$/;

const VALID_ON_OPTIONS: ReadonlySet<string> = new Set(["new", "collection", "member"]);

include(Mapper, Redirection);

interface ScopeOptions {
  as?: MapperAs;
  module?: string;
  shallowPath?: string | null;
  shallowPrefix?: string | null;
  [key: string]: unknown;
}

interface MountOptions extends Omit<RouteOptions, "as"> {
  as?: MapperAs;
  at?: string | null;
  via?: string | string[] | false | null;
}

declare const mapperDefault: unique symbol;
type MapperDefault = { readonly [mapperDefault]: true };
type MapperAs = string | null | false | MapperDefault;

interface MatchOptions {
  as?: MapperAs;
  via?: string | string[] | null;
  to?: string | MountableApp | Redirect | null;
  controller?: string | RegExp | null;
  action?: string | null;
  on?: string | null;
  defaults?: Record<string, string | null> | null;
  constraints?: RouteOptions["constraints"] | null;
  anchor?: boolean | null;
  format?: boolean | string | RegExp | null;
  path?: string | null;
  internal?: boolean | null;
  [key: string]: unknown;
}

interface NamespaceOptions {
  module?: string;
  [key: string]: unknown;
  as?: MapperAs;
  path?: string | null | MapperDefault;
  shallowPath?: string | null | MapperDefault;
  shallowPrefix?: MapperAs;
}

interface MapMatchOptions {
  constraints?: RouteOptions["constraints"] | null;
  anchor?: boolean | null;
  format?: boolean | string | RegExp | null;
  path?: string | null;
  as?: MapperAs;
  via?: string | string[] | null;
  to?: string | MountableApp | Redirect | null;
  controller?: string | RegExp | null;
  action?: string | null;
  on?: string | null;
  internal?: boolean | null;
  mapping?: Record<string, unknown> | null;
}
