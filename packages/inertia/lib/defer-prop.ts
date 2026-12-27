import { isPlainObject } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { prepend, type Included } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import { IgnoreOnFirstLoadProp } from "./ignore-on-first-load-prop.js";
import type { PropBlock, PropOptions } from "./base-prop.js";
import { LiveStream } from "./live-stream.js";
import { PropCacheable, type CacheableState } from "./prop-cacheable.js";
import { PropLiveable, type LiveableState } from "./prop-liveable.js";
import { PropMergeable, type MergeableState } from "./prop-mergeable.js";
import { PropOnceable, type OnceableState } from "./prop-onceable.js";

// eslint-disable-next-line unused-imports/no-unused-vars
export interface DeferProp<T = unknown>
  extends
    Included<typeof PropLiveable>,
    LiveableState,
    Omit<Included<typeof PropCacheable>, "call">,
    CacheableState,
    Included<typeof PropMergeable>,
    MergeableState,
    Included<typeof PropOnceable>,
    OnceableState {}

export class DeferProp<T = unknown> extends IgnoreOnFirstLoadProp<T> {
  static readonly DEFAULT_GROUP = "default";

  static {
    prepend(this, PropOnceable);
    prepend(this, PropMergeable);
    prepend(this, PropCacheable);
    prepend(this, PropLiveable);
  }

  readonly group: string;
  /** @internal */
  private _rescue: boolean;

  /**
   * @inlinedFrom InertiaRails::PropLiveable#initialize inertia_rails/v3.24.0/lib/inertia_rails/prop_liveable.rb:6-13
   * @inlinedFrom InertiaRails::PropCacheable#initialize inertia_rails/v3.24.0/lib/inertia_rails/prop_cacheable.rb:5-19
   * @inlinedFrom InertiaRails::PropMergeable#initialize inertia_rails/v3.24.0/lib/inertia_rails/prop_mergeable.rb:7-21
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

    if (rtest(props.deepMerge) && rtest(props.merge)) {
      throw new ArgumentError("Cannot set both `deep_merge` and `merge` to true");
    }

    this._deepMerge = Object.hasOwn(props, "deepMerge") ? (props.deepMerge as boolean) : false;
    this._merge = rtest(props.merge) ? props.merge : this._deepMerge;
    this.matchOn =
      props.matchOn == null
        ? null
        : Array.isArray(props.matchOn)
          ? (props.matchOn as string[])
          : [props.matchOn as string];
    this.appendsAtPaths = [];
    this.prependsAtPaths = [];
    this._append = true;

    if ("append" in props) this.append(props.append);
    if ("prepend" in props) this.prepend(props.prepend);

    this._once = Object.hasOwn(props, "once") ? (props.once as boolean) : false;
    this.onceKey = props.key ?? null;
    this.onceExpiresIn = props.expiresIn ?? null;
    this._fresh = Object.hasOwn(props, "fresh") ? (props.fresh as boolean) : false;

    this.group = rtest(props.group) ? (props.group as string) : DeferProp.DEFAULT_GROUP;
    this._rescue = Object.hasOwn(props, "rescue") ? (props.rescue as boolean) : false;

    if (this.isLive() && (this as { isMerge?(): boolean }).isMerge?.()) {
      throw new ArgumentError("Live updates are not supported on merge props");
    }
  }

  isDeferred(): boolean {
    return true;
  }

  isRescue(): boolean {
    return this._rescue;
  }
}
