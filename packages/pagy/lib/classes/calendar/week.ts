import type { Time as RubyTime } from "@blazetrails/date";

import type { Options } from "../../pagy.js";
import { Calendar } from "./calendar.js";
import { Unit } from "./unit.js";
import type { Time } from "./unit.js";

export class Week extends Unit {
  static override readonly DEFAULT: Readonly<Options> = Object.freeze({
    order: "asc",
    format: "%Y-%W",
  });

  /** @internal */
  override assignUnitVariables(): void {
    super.assignUnitVariables();
    this._initial = this._starting.beginningOfWeek();
    this._final = this._ending.nextWeek().beginningOfWeek();
    this._last = this.pageOffset(this._initial, this._final);
    this._from = this.startingTimeFor(this._page);
    this._to = this._from.nextWeek();
  }

  /** @internal */
  override startingTimeFor(page: number): Time {
    return this._initial.weeksSince(this.timeOffsetFor(page));
  }

  /** @internal */
  override pageOffsetAt(time: Time): number {
    return this.pageOffset(this._initial, time.beginningOfWeek());
  }

  /** @internal */
  private pageOffset(timeA: Time, timeB: Time): number {
    return Math.floor(
      Math.trunc(Number((timeB.time as RubyTime).minus(timeA.time as RubyTime))) / 604800,
    );
  }
}
Calendar.Week = Week;
