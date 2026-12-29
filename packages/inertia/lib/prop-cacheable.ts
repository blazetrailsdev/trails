import { isPlainObject } from "@blazetrails/activesupport";
import { expandCacheKey } from "@blazetrails/activesupport/cache";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjIsProc, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { ActiveSupportJSON } from "@blazetrails/activesupport";
import { BaseProp, type Controller, type PropOptions } from "./base-prop.js";
import { InertiaRails } from "./namespaces.js";
import { RawJson } from "./raw-json.js";

export type CacheArg = unknown;

export interface CacheableState {
  /** @internal */
  _cacheKey?: string | null;
  /** @internal */
  _cacheOptions?: Readonly<Record<string, unknown>> | null;
}

interface PropCacheableHost extends BaseProp, CacheableState {
  isCached: typeof isCached;
  resolveForCache: typeof resolveForCache;
}

export function isCached(this: PropCacheableHost): boolean {
  return this._cacheKey != null;
}

/** @missingRailsCall to_json — PERMANENT */
export async function call(
  this: PropCacheableHost,
  controller: Controller,
  options: PropOptions = {},
): Promise<unknown> {
  if (!this.isCached()) return rbCallSuper(this, call, controller, options);

  const json = (await InertiaRails.cacheStore().fetch(
    this._cacheKey!,
    { ...(this._cacheOptions ?? {}) },
    async () =>
      ActiveSupportJSON.encode(
        await this.resolveForCache(rbCallSuper(this, call, controller, options), controller),
      ),
  )) as string;
  return new RawJson(json);
}

/**
 * @internal
 * @missingRailsName instanceExec — PERMANENT
 */
export async function resolveForCache(
  this: PropCacheableHost,
  value: unknown,
  controller: Controller,
): Promise<unknown> {
  if (InertiaRails.PropsResolver!.isSerializer(value)) {
    return this.resolveForCache(value.toInertia(), controller);
  }

  value = await value;
  if (rbObjIsProc(value)) {
    return this.resolveForCache(value.call(controller, controller), controller);
  } else if (value instanceof BaseProp) {
    return this.resolveForCache(value.call(controller), controller);
  } else if (value instanceof Map || isPlainObject(value)) {
    const resolved: Record<string, unknown> = {};
    for (const [key, inner] of value instanceof Map ? value : Object.entries(value)) {
      resolved[rbObjAsString(key)] = await this.resolveForCache(inner, controller);
    }
    return resolved;
  } else if (Array.isArray(value)) {
    const resolved: unknown[] = [];
    for (const inner of value) resolved.push(await this.resolveForCache(inner, controller));
    return resolved;
  } else {
    return value;
  }
}

/** @internal */
export function deriveCacheKey(this: unknown, rawKey: unknown): string {
  const expanded = expandCacheKey(rawKey);
  return `inertia_rails/@2/${expanded}`;
}

export const PropCacheable = { isCached, call, resolveForCache, deriveCacheKey };
