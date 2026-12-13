/** @internal */

import { expandCacheKey, lookupStore } from "@blazetrails/activesupport/cache";
import { Autoload, classAttribute, Concern, extend, include } from "@blazetrails/activesupport";
import { Fragments } from "./caching/fragments.js";
import type { CacheOptions, CacheStore, Configuration, Extended } from "@blazetrails/activesupport";

export type ViewCacheDependency = (this: CachingHost) => unknown;

export type LookupStoreArgument =
  | CacheStore
  | `:${string}`
  | readonly [`:${string}`, ...unknown[]]
  | null;

export interface CachingClassMethods {
  get cacheStore(): CacheStore | null;
  set cacheStore(store: LookupStoreArgument);
  performCaching?: boolean;
  defaultStaticExtension?: string;
  enableFragmentCacheLogging?: boolean;
  _viewCacheDependencies?: ViewCacheDependency[];
}

export interface CachingHost {
  constructor: CachingClassMethods;
  get cacheStore(): CacheStore | null;
  set cacheStore(store: LookupStoreArgument);
  performCaching?: boolean;
  isCacheConfigured(): CacheStore | boolean | null | undefined;
}

type ConfigReceiver = { config(): Configuration & { cacheStore: CacheStore | null } };

export const ConfigMethods = {
  get cacheStore(): CacheStore | null {
    return this.config().cacheStore;
  },

  set cacheStore(store: LookupStoreArgument) {
    this.config().cacheStore = lookupStore(store);
  },

  /** @internal */
  isCacheConfigured(this: Omit<CachingHost, "constructor" | "isCacheConfigured">) {
    return this.performCaching && this.cacheStore;
  },
} satisfies ThisType<ConfigReceiver>;

export function viewCacheDependency(
  this: CachingClassMethods,
  dependency: ViewCacheDependency,
): void {
  this._viewCacheDependencies = [...this._viewCacheDependencies!, dependency];
}

export const ClassMethods = { viewCacheDependency };

export const Caching = { ClassMethods, viewCacheDependencies, cache } as {
  ClassMethods: typeof ClassMethods;
  viewCacheDependencies: typeof viewCacheDependencies;
  cache: typeof cache;
  Fragments: typeof Fragments;
} & Autoload.Autoload &
  Extended<typeof Autoload>;
extend(Caching, Concern);
extend(Caching, Autoload);
Caching.eagerAutoload(() => {
  Caching.autoload("Fragments");
});
Caching.Fragments = Fragments;
include(Caching, ConfigMethods);
include(Caching, Fragments);
Concern.included.call(
  Caching,
  null,
  function (
    this: CachingClassMethods & {
      configAccessor(...names: string[]): void;
      helperMethod(...methods: string[]): void;
    },
  ) {
    extend(this, ConfigMethods);

    this.configAccessor("defaultStaticExtension");
    this.defaultStaticExtension ||= ".html";

    this.configAccessor("performCaching");
    if (this.performCaching == null) this.performCaching = true;

    this.configAccessor("enableFragmentCacheLogging");
    this.enableFragmentCacheLogging = false;

    classAttribute.call(this, "_viewCacheDependencies", { default: [] });
    if (typeof this.helperMethod === "function") this.helperMethod("viewCacheDependencies");
  },
);

export function viewCacheDependencies(this: CachingHost): unknown[] {
  const out: unknown[] = [];
  for (const dep of this.constructor._viewCacheDependencies!) {
    const value = dep.call(this);
    if (value != null && value !== false) out.push(value);
  }
  return out;
}

export function cache<T>(
  this: CachingHost,
  key: unknown,
  options: CacheOptions,
  block: () => T,
): Promise<T>;
export function cache<T>(this: CachingHost, key: unknown, block: () => T): Promise<T>;
export async function cache<T>(
  this: CachingHost,
  key: unknown,
  optionsOrBlock: CacheOptions | (() => T),
  maybeBlock?: () => T,
): Promise<T> {
  const block = typeof optionsOrBlock === "function" ? optionsOrBlock : maybeBlock!;
  const options = typeof optionsOrBlock === "function" ? ({} as CacheOptions) : optionsOrBlock;

  if (this.isCacheConfigured()) {
    return (await this.cacheStore!.fetch(expandCacheKey(key, "controller"), options, block)) as T;
  } else {
    return await block();
  }
}
