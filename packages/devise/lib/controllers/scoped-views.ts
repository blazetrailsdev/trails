import { Concern, extend } from "@blazetrails/activesupport";
import { classModule } from "@blazetrails/ruby-compat/include";
import { Devise } from "../namespaces.js";

interface Host {
  _scopedViews?: unknown;
}

export const ClassMethods = {
  isScopedViews(this: Host): unknown {
    return Object.hasOwn(this, "_scopedViews") ? this._scopedViews : Devise.scopedViews;
  },

  set scopedViews(value: unknown) {
    (this as Host)._scopedViews = value;
  },
};

export class ScopedViews {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;
}

extend(ScopedViews, Concern);
Object.defineProperty(ScopedViews, "ClassMethods", { value: ClassMethods });

Devise.Controllers.ScopedViews = ScopedViews;
