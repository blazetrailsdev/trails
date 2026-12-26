import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { prepend, type Included } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import { BaseProp, type PropBlock, type PropOptions } from "./base-prop.js";
import { LiveStream } from "./live-stream.js";
import { PropLiveable, type LiveableState } from "./prop-liveable.js";
import { PropMergeable, type MergeableState } from "./prop-mergeable.js";
import { PropOnceable, type OnceableState } from "./prop-onceable.js";

// eslint-disable-next-line unused-imports/no-unused-vars
export interface MergeProp<T = unknown>
  extends
    Included<typeof PropLiveable>,
    LiveableState,
    Included<typeof PropMergeable>,
    MergeableState,
    Included<typeof PropOnceable>,
    OnceableState {}

export class MergeProp<T = unknown> extends BaseProp<T> {
  static {
    prepend(this, PropOnceable);
    prepend(this, PropMergeable);
    prepend(this, PropLiveable);
  }

  /**
   * @inlinedFrom InertiaRails::PropLiveable#initialize inertia_rails/v3.24.0/lib/inertia_rails/prop_liveable.rb:6-13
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

    this._merge = true;

    if (this.isLive() && (this as { isMerge?(): boolean }).isMerge?.()) {
      throw new ArgumentError("Live updates are not supported on merge props");
    }
  }
}
