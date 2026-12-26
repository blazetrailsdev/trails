import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { include, prepend, type Included } from "@blazetrails/ruby-compat/include";
import { BaseProp, type PropBlock, type PropOptions } from "./base-prop.js";
import { LiveStream } from "./live-stream.js";
import { PropCacheable, type CacheableState } from "./prop-cacheable.js";
import { PropLiveable, type LiveableState } from "./prop-liveable.js";

// eslint-disable-next-line unused-imports/no-unused-vars
export interface CachedProp<T = unknown>
  extends
    Included<typeof PropLiveable>,
    LiveableState,
    Omit<Included<typeof PropCacheable>, "call">,
    CacheableState {}

export class CachedProp<T = unknown> extends BaseProp<T> {
  static {
    include(this, PropCacheable);
    prepend(this, PropLiveable);
  }

  /**
   * @inlinedFrom InertiaRails::PropLiveable#initialize inertia_rails/v3.24.0/lib/inertia_rails/prop_liveable.rb:6-13
   * @inlinedFrom InertiaRails::PropCacheable#initialize inertia_rails/v3.24.0/lib/inertia_rails/prop_cacheable.rb:5-19
   */
  constructor(
    key: unknown,
    options: PropOptions | PropBlock<T> = {},
    block: PropBlock<T> | null = null,
  ) {
    if (typeof options === "function") [options, block] = [{}, options];
    super(block);
    options = { ...options };
    if ("live" in options) {
      this._liveStreams = LiveStream.names(hashDelete(options, "live"));
    }
    this._liveThrottle = this.liveThrottleFrom(hashDelete(options, "throttle"));

    const cacheArg: PropOptions = Object.assign(options, { key });
    if (!("key" in cacheArg)) throw new ArgumentError("cache: hash requires a :key");

    this._cacheKey = this.deriveCacheKey(hashDelete(cacheArg, "key"));
    this._cacheOptions = Object.freeze(cacheArg);

    if (this.isLive() && (this as { isMerge?(): boolean }).isMerge?.()) {
      throw new ArgumentError("Live updates are not supported on merge props");
    }
  }
}
