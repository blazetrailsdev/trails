import { classify, dasherize, singularize, underscore, wrap } from "@blazetrails/activesupport";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbClassInheritedP } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import {
  rbInspect,
  rbObjAsString,
  rbObjRespondTo,
  rbProcCall,
} from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { strSqueeze, trTrans } from "@blazetrails/ruby-compat/string/tr";
import type { Getter } from "./devise.js";
import type { LockableClass } from "./models/lockable.js";
import type { OmniauthableClass } from "./models/omniauthable.js";
import { Devise } from "./namespaces.js";

type Options = Record<string, unknown>;
type AnyClass = abstract new (...args: never[]) => unknown;

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Mapping {
  /** @noRailsEquivalent PERMANENT */
  isDatabaseAuthenticatable(): boolean;
  /** @noRailsEquivalent PERMANENT */
  isRememberable(): boolean;
  /** @noRailsEquivalent PERMANENT */
  isOmniauthable(): boolean;
  /** @noRailsEquivalent PERMANENT */
  isRecoverable(): boolean;
  /** @noRailsEquivalent PERMANENT */
  isRegisterable(): boolean;
  /** @noRailsEquivalent PERMANENT */
  isValidatable(): boolean;
  /** @noRailsEquivalent PERMANENT */
  isConfirmable(): boolean;
  /** @noRailsEquivalent PERMANENT */
  isLockable(): boolean;
  /** @noRailsEquivalent PERMANENT */
  isTimeoutable(): boolean;
  /** @noRailsEquivalent PERMANENT */
  isTrackable(): boolean;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Mapping {
  readonly singular: string;
  readonly scopedPath: string;
  readonly path: string;
  controllers!: Hash<string, string>;
  pathNames!: Hash<string, string>;
  readonly className: string;
  readonly signOutVia: string | string[];
  readonly format: unknown;
  usedRoutes!: string[];
  usedHelpers!: string[];
  failureApp: unknown;
  readonly routerName: string | null;

  /** @internal */
  private _klass: Getter;
  /** @internal */
  private _pathPrefix: string | null;
  /** @internal */
  private _modules?: string[];
  /** @internal */
  private _strategies?: string[];
  /** @internal */
  private _routes?: string[];
  /** @internal */
  private _authenticatable?: boolean;
  /** @internal */
  private _constraints?: Options;
  /** @internal */
  private _defaults?: Options;

  get name(): string {
    return this.singular;
  }

  static findScopeBang(obj: unknown): string {
    if (rbObjRespondTo(obj, "deviseScope")) obj = (obj as { deviseScope: unknown }).deviseScope;
    if (typeof obj === "string") {
      return obj;
    } else if (typeof obj === "function") {
      for (const m of Object.values(Devise.mappings)) {
        if (rbClassInheritedP(obj, m.to)) return m.name;
      }
    } else {
      for (const m of Object.values(Devise.mappings)) {
        if (obj instanceof m.to) return m.name;
      }
    }

    throw new RuntimeError(`Could not find a valid mapping for ${rbInspect(obj)}`);
  }

  static findByPathBang(path: string, pathType: "fullpath" | "path" = "fullpath"): Mapping {
    for (const m of Object.values(Devise.mappings)) {
      if (path.includes(m[pathType])) return m;
    }
    throw new RuntimeError(`Could not find a valid mapping for path ${rbInspect(path)}`);
  }

  constructor(name: string, options: Options) {
    this.scopedPath =
      options.as != null && options.as !== false ? `${options.as as string}/${name}` : name;
    this.singular =
      (options.singular as string | undefined) ??
      singularize(trTrans(this.scopedPath, "/", "_", false));

    this.className = rbObjAsString(options.className ?? classify(name));
    this._klass = Devise.ref(this.className);

    this.path = String(options.path ?? name);
    this._pathPrefix = (options.pathPrefix as string | undefined) ?? null;

    this.signOutVia = (options.signOutVia as string | string[] | undefined) ?? Devise.signOutVia;
    this.format = options.format ?? null;

    this.routerName = (options.routerName as string | undefined) ?? null;

    this.defaultFailureApp(options);
    this.defaultControllers(options);
    this.defaultPathNames(options);
    this.defaultUsedRoute(options);
    this.defaultUsedHelpers(options);
  }

  get modules(): string[] {
    return (this._modules ??= rbObjRespondTo(this.to, "deviseModules")
      ? (this.to as unknown as { deviseModules: string[] }).deviseModules
      : []);
  }

  get to(): AnyClass & LockableClass & OmniauthableClass {
    return this._klass.get() as AnyClass & LockableClass & OmniauthableClass;
  }

  get strategies(): string[] {
    return (this._strategies ??= [
      ...new Set(this.modules.map((m) => Devise.STRATEGIES[m] ?? null).filter((s) => s != null)),
    ].reverse());
  }

  get noInputStrategies(): string[] {
    return this.strategies.filter((s) => Devise.NO_INPUT.includes(s));
  }

  get routes(): string[] {
    return (this._routes ??= [
      ...new Set(this.modules.map((m) => Devise.ROUTES[m] ?? null).filter((r) => r != null)),
    ]);
  }

  isAuthenticatable(): boolean {
    return (this._authenticatable ||= this.modules.some((m) => /authenticatable/i.test(m)));
  }

  get fullpath(): string {
    return strSqueeze(`/${this._pathPrefix ?? ""}/${this.path}`, ["/"]);
  }

  static addModule(m: string): void {
    rbModDefineMethod(
      Mapping,
      `is${m.charAt(0).toUpperCase()}${m.slice(1)}`,
      function (this: Mapping) {
        return this.modules.includes(m);
      },
    );
  }

  /** @internal */
  private defaultFailureApp(options: Options): void {
    this.failureApp = options.failureApp ?? Devise.FailureApp;
    if (typeof this.failureApp === "string") {
      const ref = Devise.ref(this.failureApp);
      this.failureApp = (env: unknown) => rbProcCall(ref.get(), env);
    }
  }

  /** @internal */
  private defaultControllers(options: Options): void {
    const mod = (options.module as string | undefined) ?? "devise";
    this.controllers = new Hash<string, string>((h, k) => {
      const v = `${mod}/${dasherize(underscore(k))}`;
      h.set(k, v);
      return v;
    });
    if (options.controllers != null) this.controllers.mergeBang(options.controllers);
    this.controllers.each((k, v) => this.controllers.set(k, String(v)));
  }

  /** @internal */
  private defaultPathNames(options: Options): void {
    this.pathNames = new Hash<string, string>((h, k) => {
      const v = dasherize(underscore(k));
      h.set(k, v);
      return v;
    });
    this.pathNames.set("registration", "");
    if (options.pathNames != null) this.pathNames.mergeBang(options.pathNames);
  }

  /** @internal */
  private defaultConstraints(options: Options): void {
    this._constraints = {};
    if (options.constraints != null) Object.assign(this._constraints, options.constraints);
  }

  /** @internal */
  private defaultDefaults(options: Options): void {
    this._defaults = {};
    if (options.defaults != null) Object.assign(this._defaults, options.defaults);
  }

  /** @internal */
  private defaultUsedRoute(options: Options): void {
    const singularizer = (s: string) => singularize(s);

    if (Object.hasOwn(options, "only")) {
      const only = wrap(options.only as string | string[]).map(singularizer);
      this.usedRoutes = this.routes.filter((r) => only.includes(r));
    } else if (options.skip === "all") {
      this.usedRoutes = [];
    } else {
      const skip = wrap(options.skip as string | string[] | undefined).map(singularizer);
      this.usedRoutes = this.routes.filter((r) => !skip.includes(r));
    }
  }

  /** @internal */
  private defaultUsedHelpers(options: Options): void {
    const singularizer = (s: string) => singularize(s);

    let skip;
    if (options.skipHelpers === true) {
      this.usedHelpers = this.usedRoutes;
    } else if ((skip = options.skipHelpers) != null && skip !== false) {
      const skipped = wrap(skip as string | string[]).map(singularizer);
      this.usedHelpers = this.routes.filter((r) => !skipped.includes(r));
    } else {
      this.usedHelpers = this.routes;
    }
  }
}

Devise.Mapping = Mapping;
