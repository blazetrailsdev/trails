import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { prepend, type Included } from "@blazetrails/ruby-compat/include";
import { BaseProp, type PropBlock, type PropOptions } from "./base-prop.js";
import { LiveStream } from "./live-stream.js";
import { PropLiveable, type LiveableState } from "./prop-liveable.js";
import { PropOnceable, type OnceableState } from "./prop-onceable.js";

// eslint-disable-next-line unused-imports/no-unused-vars
export interface OnceProp<T = unknown>
  extends
    Included<typeof PropLiveable>,
    LiveableState,
    Included<typeof PropOnceable>,
    OnceableState {}

export class OnceProp<T = unknown> extends BaseProp<T> {
  static {
    prepend(this, PropOnceable);
    prepend(this, PropLiveable);
  }

  /**
   * @inlinedFrom InertiaRails::PropLiveable#initialize inertia_rails/v3.24.0/lib/inertia_rails/prop_liveable.rb:6-13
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

    this._once = Object.hasOwn(props, "once") ? (props.once as boolean) : false;
    this.onceKey = props.key ?? null;
    this.onceExpiresIn = props.expiresIn ?? null;
    this._fresh = Object.hasOwn(props, "fresh") ? (props.fresh as boolean) : false;

    this._once = true;

    if (this.isLive() && (this as { isMerge?(): boolean }).isMerge?.()) {
      throw new ArgumentError("Live updates are not supported on merge props");
    }
  }
}
