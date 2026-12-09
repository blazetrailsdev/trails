import type { Options } from "../../pagy.js";
import { Calendar } from "./calendar.js";
import { Unit } from "./unit.js";
import type { Time } from "./unit.js";

export class Month extends Unit {
  static override readonly DEFAULT: Readonly<Options> = Object.freeze({
    slots: 12,
    compact: true,
    order: "asc",
    format: "%b",
  });

  /** @internal */
  override assignUnitVariables(): void {
    super.assignUnitVariables();
    this._initial = this._starting.beginningOfMonth();
    this._final = this._ending.nextMonth().beginningOfMonth();
    this._last = this.monthsIn(this._final) - this.monthsIn(this._initial);
    this._from = this.startingTimeFor(this._page);
    this._to = this._from.nextMonth();
  }

  /** @internal */
  override startingTimeFor(page: number): Time {
    return this._initial.monthsSince(this.timeOffsetFor(page));
  }

  /** @internal */
  override pageOffsetAt(time: Time): number {
    return this.monthsIn(time.beginningOfMonth()) - this.monthsIn(this._initial);
  }

  /** @internal */
  private monthsIn(time: Time): number {
    return time.year * 12 + time.month;
  }
}
Calendar.Month = Month;
