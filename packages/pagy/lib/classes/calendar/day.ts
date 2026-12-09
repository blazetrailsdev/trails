import type { Time as RubyTime } from "@blazetrails/date";

import type { Options } from "../../pagy.js";
import { Calendar } from "./calendar.js";
import { Unit } from "./unit.js";
import type { Time } from "./unit.js";

export class Day extends Unit {
  static override readonly DEFAULT: Readonly<Options> = Object.freeze({
    slots: 31,
    compact: true,
    order: "asc",
    format: "%d",
  });

  /** @internal */
  override assignUnitVariables(): void {
    super.assignUnitVariables();
    this._initial = this._starting.beginningOfDay();
    this._final = this._ending.tomorrow().beginningOfDay();
    this._last = this.pageOffset(this._initial, this._final);
    this._from = this.startingTimeFor(this._page);
    this._to = this._from.tomorrow();
  }

  /** @internal */
  override startingTimeFor(page: number): Time {
    return this._initial.daysSince(this.timeOffsetFor(page));
  }

  /** @internal */
  override pageOffsetAt(time: Time): number {
    return this.pageOffset(this._initial, time.beginningOfDay());
  }

  /** @internal */
  private pageOffset(timeA: Time, timeB: Time): number {
    return Math.floor(
      Math.trunc(Number((timeB.time as RubyTime).minus(timeA.time as RubyTime))) / 86400,
    );
  }
}
Calendar.Day = Day;
