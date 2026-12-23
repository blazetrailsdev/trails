/** @internal */

import {
  defineModule,
  include,
  includedModules,
  includeForSubclasses,
  isModuleIncluded,
  constSet,
  Kernel,
} from "@blazetrails/ruby-compat/include";
import { rbClearMethodCache, rbSeatSuper } from "@blazetrails/ruby-compat/method-cache";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { moduleParents } from "@blazetrails/activesupport";

import { AbstractController } from "../../namespaces.js";

import type { RouteSet } from "../../action-dispatch/routing/route-set.js";
import type { HelpersClassMethods } from "../helpers.js";

type HelperMethodsModule = Record<string, (...args: unknown[]) => unknown>;
type ClassModule = { prototype: object };

export interface UrlHelpersRouteSet {
  urlHelpers(includePathHelpers?: boolean): HelperMethodsModule | ClassModule;
}

export interface RoutesHelpersClassMethods extends HelpersClassMethods {
  trailtieRoutesUrlHelpers?(includePathHelpers?: boolean): HelperMethodsModule;
}

interface RoutesHelpersModule {
  /**
   * @inventedArm if — PERMANENT
   * @inventedArm includedModules — PERMANENT
   */
  with(
    routes: UrlHelpersRouteSet,
    includePathHelpers?: boolean,
  ): (cls: RoutesHelpersControllerClass) => void;
  inherited: typeof inherited;
}

export const RoutesHelpers = defineModule({}) as RoutesHelpersModule;
Object.defineProperty(RoutesHelpers, "with", {
  value: function (
    routes: UrlHelpersRouteSet,
    includePathHelpers = true,
  ): (cls: RoutesHelpersControllerClass) => void {
    return (cls) => {
      const inheritedDescriptor = (
        owner: object,
        key: string,
        descriptor: PropertyDescriptor,
      ): PropertyDescriptor => {
        const previous = Object.getOwnPropertyDescriptor(owner, key);
        const isWired = (self: object): boolean =>
          self === cls || (self as { constructor?: unknown }).constructor === cls;
        const fallback = (self: object): unknown => {
          if (previous) return previous.get ? previous.get.call(self) : previous.value;
          return (
            Reflect.get(Object.getPrototypeOf(owner) as object, key, self) ??
            (Object.hasOwn(Kernel, key) ? Reflect.get(Kernel, key) : undefined)
          );
        };
        if (typeof descriptor.value === "function") {
          const method = descriptor.value as (...args: unknown[]) => unknown;
          return {
            configurable: true,
            enumerable: false,
            writable: true,
            value: function (this: object, ...args: unknown[]): unknown {
              const next = isWired(this)
                ? fallback(this)
                : isModuleIncluded(this.constructor, mod)
                  ? (fallback(this) ?? method)
                  : method;
              return (next as (...args: unknown[]) => unknown).apply(this, args);
            },
          };
        }
        return {
          configurable: true,
          enumerable: false,
          get(this: object) {
            if (isWired(this)) return fallback(this);
            return descriptor.get ? descriptor.get.call(this) : descriptor.value;
          },
          set(this: object, value: unknown) {
            Object.defineProperty(this, key, {
              value,
              writable: true,
              configurable: true,
              enumerable: false,
            });
          },
        };
      };
      const namespace = moduleParents(cls).find((m) =>
        rbObjRespondTo(m, "trailtieRoutesUrlHelpers"),
      ) as RoutesHelpersClassMethods | undefined;
      const mod =
        namespace !== undefined
          ? namespace.trailtieRoutesUrlHelpers!(includePathHelpers)
          : routes.urlHelpers(includePathHelpers);
      const proto = cls.prototype;
      includeForSubclasses(cls, mod);
      let earlier = installedMembers.get(proto);
      if (!earlier) installedMembers.set(proto, (earlier = []));
      const installed = new Map<string, PropertyDescriptor>();
      let isolated = isolatedPrototypes.get(proto);
      if (!isolated) isolatedPrototypes.set(proto, (isolated = Object.create(proto) as object));
      const wired = wiredHelpers.get(proto) ?? [];
      if (!wired.includes(mod)) wiredHelpers.set(proto, [...wired, mod]);
      const isolate = (key: string): void => {
        Object.defineProperty(isolated, key, {
          value: undefined,
          writable: true,
          configurable: true,
        });
      };
      const inherited = (key: string, descriptor: PropertyDescriptor): PropertyDescriptor => {
        const included = earlier.some((members) => isIncludedMember(proto, key, members));
        if (!Object.hasOwn(proto, key) || included) isolate(key);
        return inheritedDescriptor(proto, key, descriptor);
      };
      const includedMembers = new Set<unknown>();
      for (const m of includedModules(cls)) {
        const source = typeof m === "function" ? (m as ClassModule).prototype : m;
        if (source === null || typeof source !== "object") continue;
        for (const name of Object.getOwnPropertyNames(source)) {
          const member = Object.getOwnPropertyDescriptor(source, name)!;
          if (typeof member.value === "function") includedMembers.add(member.value);
          if (member.get !== undefined) includedMembers.add(member.get);
        }
      }
      const isCopiedFromIncludedModule = (key: string): boolean => {
        const own = Object.getOwnPropertyDescriptor(proto, key)!;
        return (
          (own.value !== undefined && includedMembers.has(own.value)) ||
          (own.get !== undefined && includedMembers.has(own.get))
        );
      };
      for (const [key, descriptor] of includedDescriptors(cls, mod)) {
        if (
          Object.hasOwn(proto, key) &&
          !earlier.some((included) => isIncludedMember(proto, key, included)) &&
          !isCopiedFromIncludedModule(key)
        ) {
          continue;
        }
        const wrapped = inheritedDescriptor(proto, key, descriptor);
        Object.defineProperty(proto, key, wrapped);
        rbClearMethodCache();
        installed.set(key, wrapped);
      }
      const moduleRoutes = (mod as { _routes?: Partial<RouteSet> })._routes;
      earlier.push(installed);
      for (const name of moduleRoutes?.namedRoutes?.helperNames() ?? []) {
        if (installed.has(name)) isolate(name);
      }
      moduleRoutes?.namedRoutes?._appendIncluder(
        proto,
        includePathHelpers,
        installed,
        earlier,
        inherited,
      );
      Object.defineProperty(
        cls,
        "_routes",
        inheritedDescriptor(cls, "_routes", { value: moduleRoutes ?? routes }),
      );
    };
  },
  writable: true,
  configurable: true,
});

/** @noRailsEquivalent PERMANENT */
export function inherited(klass: RoutesHelpersControllerClass, includePathHelpers = true): void {
  const namespace = moduleParents(klass).find((m) =>
    rbObjRespondTo(m, "trailtieRoutesUrlHelpers"),
  ) as RoutesHelpersClassMethods | undefined;
  const proto = klass.prototype;
  const superclass = Object.getPrototypeOf(proto) as object;
  let helpers: (HelperMethodsModule | ClassModule)[] | undefined;
  if (namespace !== undefined) {
    const isolated = isolatedPrototypes.get(superclass);
    if (isolated) Object.setPrototypeOf(proto, isolated);
    namespacedPrototypes.add(proto);
    helpers = [namespace.trailtieRoutesUrlHelpers!(includePathHelpers)];
  } else {
    let isNamespaced = false;
    for (let o: object | null = proto; o; o = Object.getPrototypeOf(o) as object | null) {
      isNamespaced ||= namespacedPrototypes.has(o);
      if (isNamespaced) helpers ??= wiredHelpers.get(o);
    }
  }
  if (helpers === undefined) return;

  const ownRoutes = Object.getOwnPropertyDescriptor(klass, "_routes");
  const included = new Map<string, PropertyDescriptor>();
  const superMethods = new Map<string, unknown>();
  for (const mod of includedModules(klass)) {
    const members = typeof mod === "function" ? (mod as ClassModule).prototype : (mod as object);
    for (const key of Object.getOwnPropertyNames(members)) {
      const member = Object.getOwnPropertyDescriptor(members, key)!;
      const own = Object.getOwnPropertyDescriptor(proto, key);
      if (key === "constructor" || !own) continue;
      if (own.value === member.value && own.get === member.get) included.set(key, own);
    }
  }
  for (const [key, own] of included) {
    delete (proto as Record<string, unknown>)[key];
    const seats = Object.create(null) as PropertyDescriptorMap;
    rbSeatSuper(superclass, key, own.value, seats);
    for (const slot of Object.getOwnPropertySymbols(seats)) {
      superMethods.set(key, (seats as Record<symbol, PropertyDescriptor>)[slot].value);
    }
  }
  for (const mod of helpers) include(klass, mod);
  for (const [key, own] of included) {
    for (let method: unknown = own.value; typeof method === "function";) {
      const seats = Object.create(null) as PropertyDescriptorMap;
      rbSeatSuper(proto, key, method, seats);
      const [slot] = Object.getOwnPropertySymbols(seats);
      if (slot === undefined) break;
      method = Object.getOwnPropertyDescriptor(proto, slot)?.value;
      if (method === undefined || method === superMethods.get(key)) {
        Object.defineProperties(proto, seats);
        break;
      }
    }
    Object.defineProperty(proto, key, own);
  }
  if (ownRoutes) Object.defineProperty(klass, "_routes", ownRoutes);
  rbClearMethodCache();
}

Object.defineProperty(RoutesHelpers, "inherited", {
  value: inherited,
  writable: true,
  configurable: true,
});

export interface RoutesHelpersControllerClass extends RoutesHelpersClassMethods {
  prototype: object;
}

/** @noRailsEquivalent CONVERGEABLE routes-helpers-with-includes-per-subclass */
const isolatedPrototypes = new WeakMap<object, object>();

/** @noRailsEquivalent CONVERGEABLE routes-helpers-with-includes-per-subclass */
const namespacedPrototypes = new WeakSet<object>();

/** @noRailsEquivalent CONVERGEABLE routes-helpers-with-includes-per-subclass */
const wiredHelpers = new WeakMap<object, (HelperMethodsModule | ClassModule)[]>();

const installedMembers = new WeakMap<object, Map<string, PropertyDescriptor>[]>();

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function isIncludedMember(
  proto: object,
  key: string,
  installed: Map<string, PropertyDescriptor>,
): boolean {
  const own = Object.getOwnPropertyDescriptor(proto, key);
  if (!own) return true;
  const mine = installed.get(key);
  return mine !== undefined && own.value === mine.value && own.get === mine.get;
}

function includedDescriptors(
  cls: RoutesHelpersControllerClass,
  mod: HelperMethodsModule | ClassModule,
): Map<string, PropertyDescriptor> {
  const descriptors = new Map<string, PropertyDescriptor>();
  if (typeof mod === "function") {
    const scan = class {};
    include(scan, mod);
    const ancestry = class {};
    for (const included of includedModules(scan).reverse()) {
      if (included !== mod && isModuleIncluded(cls, included as object)) {
        include(ancestry, included as object);
      }
    }
    const probe = class extends ancestry {};
    include(probe, mod);
    for (
      let current: object | null = probe.prototype;
      current && current !== ancestry.prototype;
      current = Object.getPrototypeOf(current) as object | null
    ) {
      for (const key of Object.getOwnPropertyNames(current)) {
        if (key === "constructor" || descriptors.has(key)) continue;
        descriptors.set(key, Object.getOwnPropertyDescriptor(current, key)!);
      }
    }
    return descriptors;
  }
  for (
    let current: object | null = mod;
    current && current !== Object.prototype;
    current = Object.getPrototypeOf(current) as object | null
  ) {
    for (const key of Object.getOwnPropertyNames(current)) {
      if (descriptors.has(key)) continue;
      const own = Object.getOwnPropertyDescriptor(current, key)!;
      if (!own.enumerable && Object.hasOwn(current, "constructor")) continue;
      const value = (mod as Record<string, unknown>)[key];
      if (typeof value !== "function" && key !== "_routes") continue;
      descriptors.set(key, { value, writable: true, configurable: true, enumerable: false });
    }
  }
  return descriptors;
}

export const Trailties = { RoutesHelpers };

constSet(AbstractController, "Trailties", Trailties);
