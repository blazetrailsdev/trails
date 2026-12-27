import { Concern, extend, include } from "@blazetrails/activesupport";
import { classModule } from "@blazetrails/ruby-compat/include";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbFSend, rbObjAsString, rbObjClass, rbProcCall } from "@blazetrails/ruby-compat/object";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import type { Proxying } from "./types/proxying.js";

/** @noRailsEquivalent PERMANENT */
export interface DefaultValuesMethods {
  watch(block: () => unknown): Promise<unknown>;
  unwatch(): Promise<string>;
  isExists(): Promise<boolean | null>;
}

/** @noRailsEquivalent PERMANENT */
export class DefaultValuesMethods {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @internal */
  declare _default?: unknown;

  get default(): unknown {
    const default_ = this._default ?? null;
    if (typeof default_ === "function") return rbProcCall(default_);
    else if (isSymbol(default_)) return rbFSend(this, symbolToS(default_));
    else return default_;
  }

  set default(value: unknown) {
    this._default = value;
  }

  setDefault(): Promise<unknown> {
    throw new NotImplementedError(
      `Kredis type ${rbObjAsString(rbObjClass(this))} needs to define #set_default`,
    );
  }
}

export const DefaultValues = {} as ThisType<unknown> & {
  prepended(base: null, block: (this: typeof Proxying) => void): void;
};

extend(DefaultValues, Concern);

DefaultValues.prepended(null, function () {
  this.proxying("watch", "unwatch", "isExists");

  include(this, DefaultValuesMethods);
});

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => DefaultValues, null, "Kredis::DefaultValues"]]);
