import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import type { Controller, PropBlock, PropOptions } from "./base-prop.js";
import { IgnoreOnFirstLoadProp } from "./ignore-on-first-load-prop.js";
import { InertiaRails } from "./namespaces.js";

export class LazyProp<T = unknown> extends IgnoreOnFirstLoadProp<T> {
  /** @internal */
  private _lazyValue: unknown;

  constructor(value: unknown = null, block: PropBlock<T> | null = null) {
    if (rtest(value) && block != null) {
      throw new ArgumentError("You must provide either a value or a block, not both");
    }

    InertiaRails.deprecator().warn(
      "`lazy` is deprecated and will be removed in InertiaRails 4.0, use `optional` instead.",
    );

    super(block);
    this._lazyValue = value;
  }

  override call(controller: Controller, _options: PropOptions = {}): unknown {
    const value = this.value;
    return rbObjRespondTo(value, "call")
      ? (value as PropBlock<T>).call(controller, controller)
      : value;
  }

  get value(): unknown {
    return this._lazyValue == null ? this._block : this._lazyValue;
  }
}
