import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { prepend, type Included } from "@blazetrails/ruby-compat/include";
import { BaseProp, type PropBlock, type PropOptions } from "./base-prop.js";
import { LiveStream } from "./live-stream.js";
import { PropLiveable, type LiveableState } from "./prop-liveable.js";

// eslint-disable-next-line unused-imports/no-unused-vars
export interface AlwaysProp<T = unknown> extends Included<typeof PropLiveable>, LiveableState {}

export class AlwaysProp<T = unknown> extends BaseProp<T> {
  static {
    prepend(this, PropLiveable);
  }

  /** @inlinedFrom InertiaRails::PropLiveable#initialize inertia_rails/v3.24.0/lib/inertia_rails/prop_liveable.rb:6-13 */
  constructor(props: PropOptions | PropBlock<T> = {}, block: PropBlock<T> | null = null) {
    if (typeof props === "function") [props, block] = [{}, props];
    super(block);
    props = { ...props };
    if ("live" in props) {
      this._liveStreams = LiveStream.names(hashDelete(props, "live"));
    }
    this._liveThrottle = this.liveThrottleFrom(hashDelete(props, "throttle"));

    if (this.isLive() && (this as { isMerge?(): boolean }).isMerge?.()) {
      throw new ArgumentError("Live updates are not supported on merge props");
    }
  }
}
