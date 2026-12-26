import {
  Deprecation,
  extractOptionsBang,
  type CacheStore,
  type Duration,
} from "@blazetrails/activesupport";
import { AlwaysProp } from "./always-prop.js";
import type { PropBlock, PropOptions } from "./base-prop.js";
import { CachedProp } from "./cached-prop.js";
import { Configuration } from "./configuration.js";
import { DeferProp } from "./defer-prop.js";
import { LazyProp } from "./lazy-prop.js";
import { LiveBroadcast } from "./live-broadcast.js";
import { LiveProp } from "./live-prop.js";
import { LiveStream } from "./live-stream.js";
import { MergeProp } from "./merge-prop.js";
import { InertiaRails as InertiaRailsSeat } from "./namespaces.js";
import { OnceProp } from "./once-prop.js";
import { OptionalProp } from "./optional-prop.js";
import { precognitionBang } from "./precognition.js";
import { ScrollProp } from "./scroll-prop.js";
import { VERSION } from "./version.js";

export function configure<T>(block: (config: Configuration) => T): T {
  return block(configuration());
}

export function configuration(): Configuration {
  return (InertiaRailsSeat._configuration ??= Configuration.default());
}

export function cacheStore(): CacheStore {
  return configuration().cacheStore;
}

export function deprecator(): Deprecation {
  return (InertiaRailsSeat._deprecator ??= new Deprecation());
}

export function lazy<T = unknown>(
  value: unknown = null,
  block: PropBlock<T> | null = null,
): LazyProp<T> {
  return new LazyProp(value, block);
}

export function optional<T = unknown>(
  ...args: ConstructorParameters<typeof OptionalProp<T>>
): OptionalProp<T> {
  return new OptionalProp(...args);
}

export function always<T = unknown>(
  ...args: ConstructorParameters<typeof AlwaysProp<T>>
): AlwaysProp<T> {
  return new AlwaysProp(...args);
}

export function once<T = unknown>(...args: ConstructorParameters<typeof OnceProp<T>>): OnceProp<T> {
  return new OnceProp(...args);
}

export function merge<T = unknown>(
  ...args: ConstructorParameters<typeof MergeProp<T>>
): MergeProp<T> {
  return new MergeProp(...args);
}

export function deepMerge<T = unknown>(
  options: { matchOn?: string | string[] | null } | PropBlock<T> = {},
  block: PropBlock<T> | null = null,
): MergeProp<T> {
  if (typeof options === "function") [options, block] = [{}, options];
  const { matchOn = null } = options;
  return new MergeProp({ deepMerge: true, matchOn }, block);
}

export function cache<T = unknown>(
  ...args: ConstructorParameters<typeof CachedProp<T>>
): CachedProp<T> {
  return new CachedProp(...args);
}

export function defer<T = unknown>(
  ...args: ConstructorParameters<typeof DeferProp<T>>
): DeferProp<T> {
  return new DeferProp(...args);
}

export function scroll<T = unknown>(
  metadata: unknown = null,
  options: PropOptions | PropBlock<T> = {},
  block: PropBlock<T> | null = null,
): ScrollProp<T> {
  if (typeof options === "function") [options, block] = [{}, options];
  return new ScrollProp({ metadata, ...options }, block);
}

export interface LiveOptions {
  streams?: unknown[] | null;
  throttle?: number | Duration | null;
}

type Streamables<O> = [...streamables: unknown[], options: O] | unknown[];

export function live<T = unknown>(
  ...args: [...streamables: Streamables<LiveOptions>, block: PropBlock<T>]
): LiveProp<T> {
  const block = args.at(-1) as PropBlock<T>;
  const streamables = args.slice(0, -1);
  const { streams = null, throttle = null } = extractOptionsBang(streamables) as LiveOptions;
  return new LiveProp({ live: LiveStream.option(streamables, streams), throttle }, block);
}

export interface BroadcastOptions {
  streams?: unknown[] | null;
  props?: Record<string, unknown> | null;
  toOthers?: boolean;
}

export function broadcast(...streamables: Streamables<BroadcastOptions>): Promise<unknown> {
  const {
    streams = null,
    props = null,
    toOthers = false,
  } = extractOptionsBang(streamables) as BroadcastOptions;
  return LiveBroadcast.broadcast(LiveStream.option(streamables, streams), { props, toOthers });
}

export function broadcastLater(
  ...streamables: Streamables<Omit<BroadcastOptions, "props">>
): Promise<unknown> {
  const { streams = null, toOthers = false } = extractOptionsBang(streamables) as BroadcastOptions;
  return LiveBroadcast.broadcastLater(LiveStream.option(streamables, streams), { toOthers });
}

export const InertiaRails = Object.assign(InertiaRailsSeat, {
  VERSION,
  configure,
  configuration,
  cacheStore,
  deprecator,
  lazy,
  optional,
  always,
  once,
  merge,
  deepMerge,
  cache,
  defer,
  scroll,
  live,
  broadcast,
  broadcastLater,
  precognitionBang,
});
