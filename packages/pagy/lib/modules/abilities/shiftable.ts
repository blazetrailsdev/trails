import { Pagy } from "../../pagy.js";
export interface ShiftableHost {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _page: number;
  /** @internal */
  _last: number;
  /** @internal */
  _previous?: number | null;
  /** @internal */
  _next?: unknown;
}

export const Shiftable = {
  /** @internal */
  assignPreviousAndNext(this: ShiftableHost): void {
    if (this._page !== 1) this._previous = this._page - 1;
    if (this._page !== this._last) this._next = this._page + 1;
  },
};

Pagy.Shiftable = Shiftable;
