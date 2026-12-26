import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { prepend, rbObjDup, type Included } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import { BaseProp, type PropBlock, type PropOptions } from "./base-prop.js";
import { DeferProp } from "./defer-prop.js";
import { LiveStream } from "./live-stream.js";
import { PropLiveable, type LiveableState } from "./prop-liveable.js";
import { PropMergeable, type MergeableState } from "./prop-mergeable.js";
import { ScrollMetadata, type ScrollMetadataProps } from "./scroll-metadata.js";

// eslint-disable-next-line unused-imports/no-unused-vars
export interface ScrollProp<T = unknown>
  extends
    Included<typeof PropLiveable>,
    LiveableState,
    Included<typeof PropMergeable>,
    MergeableState {}

export class ScrollProp<T = unknown> extends BaseProp<T> {
  static {
    prepend(this, PropMergeable);
    prepend(this, PropLiveable);
  }

  readonly group: string;
  /** @internal */
  private _deferred: unknown;
  /** @internal */
  private _metadata: unknown;
  /** @internal */
  private _wrapper: unknown;
  /** @internal */
  private _options: PropOptions;

  /**
   * @inlinedFrom InertiaRails::PropLiveable#initialize inertia_rails/v3.24.0/lib/inertia_rails/prop_liveable.rb:6-13
   * @inlinedFrom InertiaRails::PropMergeable#initialize inertia_rails/v3.24.0/lib/inertia_rails/prop_mergeable.rb:7-21
   */
  constructor(options: PropOptions | PropBlock<T> = {}, block: PropBlock<T> | null = null) {
    if (typeof options === "function") [options, block] = [{}, options];
    super(block);
    options = { ...options };
    if ("live" in options) {
      this._liveStreams = LiveStream.names(hashDelete(options, "live"));
    }
    this._liveThrottle = this.liveThrottleFrom(hashDelete(options, "throttle"));

    if (rtest(options.deepMerge) && rtest(options.merge)) {
      throw new ArgumentError("Cannot set both `deep_merge` and `merge` to true");
    }

    this._deepMerge = Object.hasOwn(options, "deepMerge") ? (options.deepMerge as boolean) : false;
    this._merge = rtest(options.merge) ? options.merge : this._deepMerge;
    this.matchOn =
      options.matchOn == null
        ? null
        : Array.isArray(options.matchOn)
          ? (options.matchOn as string[])
          : [options.matchOn as string];
    this.appendsAtPaths = [];
    this.prependsAtPaths = [];
    this._append = true;

    if ("append" in options) this.append(options.append);
    if ("prepend" in options) this.prepend(options.prepend);

    this._merge = true;
    this._deferred = rtest(options.defer) ? options.defer : false;
    delete options.defer;
    this.group = rtest(options.group) ? (options.group as string) : DeferProp.DEFAULT_GROUP;
    delete options.group;
    this._metadata = hashDelete(options, "metadata");
    this._wrapper = hashDelete(options, "wrapper");

    this._options = options;

    if (this.isLive() && (this as { isMerge?(): boolean }).isMerge?.()) {
      throw new ArgumentError("Live updates are not supported on merge props");
    }
  }

  isDeferred(): unknown {
    return this._deferred;
  }

  metadata(): Promise<ScrollMetadataProps> {
    return ScrollMetadata.extract(this._metadata, this._options);
  }

  withMergeIntent(scrollIntent: unknown): ScrollProp<T> {
    const copy = rbObjDup(this);
    copy.configureMergeIntent(scrollIntent);
    return copy;
  }

  /** @internal */
  protected configureMergeIntent(scrollIntent: unknown): void {
    if (scrollIntent === "prepend") {
      this.prepend(rtest(this._wrapper) ? this._wrapper : true);
    } else {
      this.append(rtest(this._wrapper) ? this._wrapper : true);
    }
  }
}
