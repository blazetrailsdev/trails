import { toI } from "@blazetrails/ruby-compat/numeric";
import type { Options } from "../../pagy.js";
import { Calendar } from "./calendar.js";
import { Unit } from "./unit.js";
import type { Time } from "./unit.js";

export class Quarter extends Unit {
  static override readonly DEFAULT: Readonly<Options> = Object.freeze({
    slots: 4,
    compact: true,
    order: "asc",
    format: "Q%q",
  });

  /** @internal */
  override pageLabel(page: unknown, options: Options = {}): string {
    options = { ...options };
    const startingTime = this.startingTimeFor(toI(page) as number);
    options.format = (
      (options.format != null && options.format !== false
        ? options.format
        : this._options.format) as string
    ).replaceAll("%q", () => String(Math.ceil(startingTime.month / 3.0)));
    return this.localize(startingTime, options);
  }

  /** @internal */
  override assignUnitVariables(): void {
    super.assignUnitVariables();
    this._initial = this._starting.beginningOfQuarter();
    this._final = this._ending.nextQuarter().beginningOfQuarter();
    this._last = Math.floor((this.monthsIn(this._final) - this.monthsIn(this._initial)) / 3);
    this._from = this.startingTimeFor(this._page);
    this._to = this._from.nextQuarter();
  }

  /** @internal */
  override startingTimeFor(page: number): Time {
    return this._initial.monthsSince(this.timeOffsetFor(page) * 3);
  }

  /** @internal */
  override pageOffsetAt(time: Time): number {
    return Math.floor(
      (this.monthsIn(time.beginningOfQuarter()) - this.monthsIn(this._initial)) / 3,
    );
  }

  /** @internal */
  private monthsIn(time: Time): number {
    return time.year * 12 + time.month;
  }
}
Calendar.Quarter = Quarter;
