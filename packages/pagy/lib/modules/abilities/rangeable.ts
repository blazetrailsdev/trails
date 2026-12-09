import { RangeError } from "../../classes/exceptions.js";
import { Pagy } from "../../pagy.js";

export interface RangeableHost {
  /** @internal */
  _inRange?: boolean;
  /** @internal */
  _last: number;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _page: number;
  /** @internal */
  _options: { raiseRangeError?: unknown };
}

export const Rangeable = {
  isInRange(this: RangeableHost, block: () => unknown): boolean {
    if (Object.hasOwn(this, "_inRange")) return this._inRange!;
    const inRange = block();
    if ((this._inRange = inRange as boolean) != null && inRange !== false) return true;
    if (this._options.raiseRangeError != null && this._options.raiseRangeError !== false) {
      throw new RangeError(this, "page", `in 1..${this._last}`, this._page);
    }

    return (this._inRange = false);
  },
};

Pagy.Rangeable = Rangeable;
