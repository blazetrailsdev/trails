import type { Options } from "../../pagy.js";
import { Calendar } from "./calendar.js";
import { Unit } from "./unit.js";
import type { Time } from "./unit.js";

export class Year extends Unit {
  static override readonly DEFAULT: Readonly<Options> = Object.freeze({
    slots: 10,
    compact: true,
    order: "asc",
    format: "%Y",
  });

  /** @internal */
  override assignUnitVariables(): void {
    super.assignUnitVariables();
    this._initial = this._starting.beginningOfYear();
    this._final = this._ending.nextYear().beginningOfYear();
    this._last = this._final.year - this._initial.year;
    this._from = this.startingTimeFor(this._page);
    this._to = this._from.nextYear();
  }

  /** @internal */
  override startingTimeFor(page: number): Time {
    return this._initial.yearsSince(this.timeOffsetFor(page));
  }

  /** @internal */
  override pageOffsetAt(time: Time): number {
    return time.beginningOfYear().year - this._initial.year;
  }
}
Calendar.Year = Year;
