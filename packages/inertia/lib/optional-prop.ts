import { isPlainObject } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { prepend, type Included } from "@blazetrails/ruby-compat/include";
import { IgnoreOnFirstLoadProp } from "./ignore-on-first-load-prop.js";
import type { PropBlock, PropOptions } from "./base-prop.js";
import { LiveStream } from "./live-stream.js";
import { PropCacheable, type CacheableState } from "./prop-cacheable.js";
import { PropLiveable, type LiveableState } from "./prop-liveable.js";
import { PropOnceable, type OnceableState } from "./prop-onceable.js";

// eslint-disable-next-line unused-imports/no-unused-vars
export interface OptionalProp<T = unknown>
  extends
    Included<typeof PropLiveable>,
    LiveableState,
    Omit<Included<typeof PropCacheable>, "call">,
    CacheableState,
    Included<typeof PropOnceable>,
    OnceableState {}

export class OptionalProp<T = unknown> extends IgnoreOnFirstLoadProp<T> {
  static {
    prepend(this, PropOnceable);
    prepend(this, PropCacheable);
    prepend(this, PropLiveable);
  }

  /**
   * @inlinedFrom InertiaRails::PropLiveable#initialize inertia_rails/v3.24.0/lib/inertia_rails/prop_liveable.rb:6-13
   * @inlinedFrom InertiaRails::PropCacheable#initialize inertia_rails/v3.24.0/lib/inertia_rails/prop_cacheable.rb:5-19
   * @inlinedFrom InertiaRails::PropOnceable#initialize inertia_rails/v3.24.0/lib/inertia_rails/prop_onceable.rb:7-14
   */
  constructor(props: PropOptions | PropBlock<T> = {}, block: PropBlock<T> | null = null) {
    if (typeof props === "function") [props, block] = [{}, props];
    super(block);
    props = { ...props };
    if ("live" in props) {
      this._liveStreams = LiveStream.names(hashDelete(props, "live"));
    }
    this._liveThrottle = this.liveThrottleFrom(hashDelete(props, "throttle"));

    const cacheArg = hashDelete(props, "cache");

    if (isPlainObject(cacheArg)) {
      if (!("key" in cacheArg)) throw new ArgumentError("cache: hash requires a :key");

      const cacheOptions: PropOptions = { ...cacheArg };
      this._cacheKey = this.deriveCacheKey(hashDelete(cacheOptions, "key"));
      this._cacheOptions = Object.freeze(cacheOptions);
    } else if (cacheArg != null && cacheArg !== false) {
      this._cacheKey = this.deriveCacheKey(cacheArg);
      this._cacheOptions = null;
    }

    this._once = Object.hasOwn(props, "once") ? (props.once as boolean) : false;
    this.onceKey = props.key ?? null;
    this.onceExpiresIn = props.expiresIn ?? null;
    this._fresh = Object.hasOwn(props, "fresh") ? (props.fresh as boolean) : false;

    if (this.isLive() && (this as { isMerge?(): boolean }).isMerge?.()) {
      throw new ArgumentError("Live updates are not supported on merge props");
    }
  }
}
