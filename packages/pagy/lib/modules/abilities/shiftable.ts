import { Pagy } from "../../pagy.js";
export interface ShiftableHost {
  _page: number;
  _last: number;
  _previous?: number | null;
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
