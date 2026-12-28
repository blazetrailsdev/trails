import { RouteSet, type DrawCallback } from "@blazetrails/actionpack/action-dispatch";
import { camelize } from "@blazetrails/activesupport";
import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { Concern, TopLevel } from "@blazetrails/activesupport";
import {
  appended,
  classModule,
  extend,
  include,
  included,
  prepend,
  rbCallSuper,
} from "@blazetrails/ruby-compat/include";
import { KERNEL_METHODS, PROTOCOL_PROBES } from "@blazetrails/ruby-compat/method-missing-proxy";
import { rbFSend, rbModMethodDefined, rbObjRespondTo } from "@blazetrails/ruby-compat/object";

type MethodMissingModule = {
  methodMissing(this: object, name: string, ...args: unknown[]): unknown;
  respondToMissing(this: object, name: string, includeAll?: boolean): boolean;
};

export class NamedRouteCollection extends RouteSet.NamedRouteCollection {
  override isRouteDefined(name: string): boolean {
    TopLevel.Trails!.application?.reloadRoutesUnlessLoaded();
    return super.isRouteDefined(name);
  }
}

const probing = new Set<string>();

const missedMountedHelper: ProxyHandler<object> = {
  get(target, name, receiver: MethodMissingModule) {
    if (
      typeof name === "symbol" ||
      Reflect.has(target, name) ||
      PROTOCOL_PROBES.has(name) ||
      KERNEL_METHODS.has(name) ||
      name.endsWith("Path") ||
      name.endsWith("Url") ||
      name.startsWith("_")
    ) {
      return Reflect.get(target, name, receiver);
    }
    if (probing.has(name)) return Reflect.get(target, name, receiver);
    probing.add(name);
    let found: boolean;
    try {
      found = receiver.respondToMissing(name);
    } finally {
      probing.delete(name);
    }
    if (!found) return undefined;
    if (Reflect.has(receiver, name)) return Reflect.get(receiver, name);
    return (...args: unknown[]) => receiver.methodMissing(name, ...args);
  },
};

export class MountedHelpers {
  static readonly [classModule] = true;

  /** @noRailsEquivalent PERMANENT */
  static readonly [included] = (base: unknown): void => {
    if (typeof base !== "function") return;
    const object = (base as { prototype: object }).prototype;
    const parent = Object.getPrototypeOf(object) as object;
    Object.setPrototypeOf(object, new Proxy(Object.create(parent) as object, missedMountedHelper));
  };

  methodMissing(this: object, methodName: string, ...args: unknown[]): unknown {
    if (methodName.endsWith("Path") || methodName.endsWith("Url")) {
      return rbCallSuper(this, MountedHelpers.prototype.methodMissing, methodName, ...args);
    } else {
      TopLevel.Trails!.application?.reloadRoutesUnlessLoaded();
      if (rbModMethodDefined(RouteSet.MountedHelpers, methodName)) {
        return rbFSend(this, methodName, ...args);
      } else {
        return rbCallSuper(this, MountedHelpers.prototype.methodMissing, methodName, ...args);
      }
    }
  }

  respondToMissing(this: object, methodName: string, includePrivate: boolean = false): boolean {
    if (methodName.endsWith("Path") || methodName.endsWith("Url")) {
      return rbCallSuper(
        this,
        MountedHelpers.prototype.respondToMissing,
        methodName,
        includePrivate,
      ) as boolean;
    } else {
      TopLevel.Trails!.application?.reloadRoutesUnlessLoaded();
      return (
        rbModMethodDefined(RouteSet.MountedHelpers, methodName) ||
        (rbCallSuper(
          this,
          MountedHelpers.prototype.respondToMissing,
          methodName,
          includePrivate,
        ) as boolean)
      );
    }
  }
}
extend(MountedHelpers, Concern);
include(MountedHelpers, RouteSet.MountedHelpers);

export class LazyRouteSet extends RouteSet {
  static NamedRouteCollection = NamedRouteCollection;
  static override MountedHelpers = MountedHelpers;

  static ProxyUrlHelpers = {
    urlFor(this: object, options: unknown): unknown {
      TopLevel.Trails!.application?.reloadRoutesUnlessLoaded();
      return rbCallSuper(this, LazyRouteSet.ProxyUrlHelpers.urlFor, options);
    },

    fullUrlFor(this: object, options: unknown): unknown {
      TopLevel.Trails!.application?.reloadRoutesUnlessLoaded();
      return rbCallSuper(this, LazyRouteSet.ProxyUrlHelpers.fullUrlFor, options);
    },

    routeFor(this: object, name: string, ...args: unknown[]): unknown {
      TopLevel.Trails!.application?.reloadRoutesUnlessLoaded();
      return rbCallSuper(this, LazyRouteSet.ProxyUrlHelpers.routeFor, name, ...args);
    },

    optimizeRoutesGeneration(this: object): unknown {
      TopLevel.Trails!.application?.reloadRoutesUnlessLoaded();
      return rbCallSuper(this, LazyRouteSet.ProxyUrlHelpers.optimizeRoutesGeneration);
    },
  };

  constructor(config?: ConstructorParameters<typeof RouteSet>[0]) {
    super(config);
    this.namedRoutes = new NamedRouteCollection();
    prepend(this.namedRoutes.urlHelpersModule, this.methodMissingModule());
    prepend(this.namedRoutes.pathHelpersModule, this.methodMissingModule());
  }

  override generateExtras(
    options: Record<string, unknown>,
    recall: Record<string, unknown> = {},
  ): [string, string[]] {
    TopLevel.Trails!.application?.reloadRoutesUnlessLoaded();
    return super.generateExtras(options, recall);
  }

  /**
   * @inventedArm setPrototypeOf — PERMANENT
   * @inventedArm if — PERMANENT
   */
  override generateUrlHelpers(supportsPath: boolean): ReturnType<RouteSet["generateUrlHelpers"]> {
    const mod = super.generateUrlHelpers(supportsPath);
    prepend({ prototype: mod }, LazyRouteSet.ProxyUrlHelpers);
    const missed: ProxyHandler<object> = {
      get(target, name, receiver: MethodMissingModule) {
        if (
          typeof name === "symbol" ||
          Reflect.has(target, name) ||
          PROTOCOL_PROBES.has(name) ||
          KERNEL_METHODS.has(name)
        ) {
          return Reflect.get(target, name, receiver);
        }
        if (!receiver.respondToMissing(name)) return undefined;
        if (Reflect.has(receiver, name)) return Reflect.get(receiver, name);
        return (...args: unknown[]) => receiver.methodMissing(name, ...args);
      },
    };
    const spliced = new WeakSet<object>();
    const splice = (object: object): void => {
      for (let proto: object | null = object; proto; proto = Object.getPrototypeOf(proto)) {
        if (spliced.has(proto)) return;
      }
      const parent = Object.getPrototypeOf(object) as object;
      Object.setPrototypeOf(object, new Proxy(Object.create(parent) as object, missed));
      spliced.add(object);
    };
    splice(mod);
    const append = (mod as unknown as Record<symbol, (base: unknown) => void>)[appended];
    Object.defineProperty(mod, appended, {
      value: (base: { prototype: object }) => {
        append(base);
        splice(base.prototype);
      },
    });
    return mod;
  }

  override async call(req: RackEnv): Promise<RackResponse> {
    TopLevel.Trails!.application?.reloadRoutesUnlessLoaded();
    return super.call(req);
  }

  override get polymorphicMappings(): RouteSet["polymorphicMappings"] {
    TopLevel.Trails!.application?.reloadRoutesUnlessLoaded();
    return super.polymorphicMappings;
  }

  override mountedHelpers(): typeof RouteSet.MountedHelpers {
    return MountedHelpers;
  }

  override defineMountedHelper(
    name: string,
    scriptNamer: Parameters<RouteSet["defineMountedHelper"]>[1] = null,
  ): void {
    super.defineMountedHelper(name, scriptNamer);

    name = camelize(name, "lower");
    if (rbModMethodDefined(MountedHelpers, name)) return;

    const shared = RouteSet.MountedHelpers.prototype;
    for (const key of [`_${name}`, name]) {
      Object.defineProperty(
        MountedHelpers.prototype,
        key,
        Object.getOwnPropertyDescriptor(shared, key)!,
      );
    }
  }

  override draw(callback: DrawCallback): void {
    TopLevel.Trails!.application?.reloadRoutesUnlessLoaded();
    super.draw(callback);
  }

  override recognizePath(
    path: string,
    environment: { method?: string | null; extras?: Record<string, unknown> } = {},
  ): Record<string, unknown> {
    TopLevel.Trails!.application?.reloadRoutesUnlessLoaded();
    return super.recognizePath(path, environment);
  }

  override recognizePathWithRequest(
    ...args: Parameters<RouteSet["recognizePathWithRequest"]>
  ): ReturnType<RouteSet["recognizePathWithRequest"]> {
    TopLevel.Trails!.application?.reloadRoutesUnlessLoaded();
    return super.recognizePathWithRequest(...args);
  }

  override routes(): ReturnType<RouteSet["routes"]> {
    TopLevel.Trails!.application?.reloadRoutesUnlessLoaded();
    return super.routes();
  }

  /** @internal */
  private _methodMissingModule?: MethodMissingModule;

  /** @internal */
  private methodMissingModule(): MethodMissingModule {
    if (this._methodMissingModule) return this._methodMissingModule;
    const mod: MethodMissingModule = {
      methodMissing(this: object, name: string, ...args: unknown[]): unknown {
        if (
          (name.endsWith("Path") || name.endsWith("Url")) &&
          TopLevel.Trails!.application?.reloadRoutesUnlessLoaded()
        ) {
          return rbFSend(this, name, ...args);
        } else {
          return rbCallSuper(this, mod.methodMissing, name, ...args);
        }
      },

      respondToMissing(this: object, name: string, includeAll: boolean = false): boolean {
        if (
          (name.endsWith("Path") || name.endsWith("Url")) &&
          TopLevel.Trails!.application?.reloadRoutesUnlessLoaded()
        ) {
          return rbObjRespondTo(this, name);
        } else {
          return rbCallSuper(this, mod.respondToMissing, name, includeAll) as boolean;
        }
      },
    };
    return (this._methodMissingModule = mod);
  }
}
