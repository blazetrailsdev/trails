import { rbDeclareIvar } from "@blazetrails/ruby-compat/object";
import { TimeWithZone } from "@blazetrails/activesupport";
import { inTimeZone } from "@blazetrails/activesupport/core-ext/date-and-time/zones";
import { include } from "@blazetrails/ruby-compat/include";
import type { Included } from "@blazetrails/ruby-compat/include";

import { Rangeable } from "../../modules/abilities/rangeable.js";
import { Shiftable } from "../../modules/abilities/shiftable.js";
import { Pagy } from "../../pagy.js";
import type { NumericHelpers, Options } from "../../pagy.js";
import { OptionError, RangeError } from "../exceptions.js";
import { Calendar } from "./calendar.js";

export interface Time extends TimeWithZone {
  tomorrow(): Time;
  nextWeek(): Time;
  nextMonth(): Time;
  nextQuarter(): Time;
  nextYear(): Time;
  beginningOfWeek(): Time;
  beginningOfQuarter(): Time;
  beginningOfDay(): Time;
  beginningOfMonth(): Time;
  beginningOfYear(): Time;
  daysSince(days: number): Time;
  weeksSince(weeks: number): Time;
  monthsSince(months: number): Time;
  yearsSince(years: number): Time;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Unit
  extends Included<typeof Rangeable>, Included<typeof Shiftable>, NumericHelpers {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Unit extends Pagy {
  static override readonly DEFAULT: Readonly<Options> = Object.freeze({ page: 1 });

  /** @internal */
  declare _order: string;
  /** @internal */
  declare _from: Time | 0;
  /** @internal */
  declare _to: Time | 0;
  /** @internal */
  declare _last: number;
  /** @internal */
  declare _starting: Time;
  /** @internal */
  declare _ending: Time;
  /** @internal */
  declare protected _initial: Time;
  /** @internal */
  declare protected _final: Time;

  constructor(options: Options = {}) {
    super();
    this.assignOptions(options);
    this.assignAndCheck({ page: 1 });
    this.assignUnitVariables();

    if (!this.isInRange(() => this._page <= this._last)) {
      this.assignEmptyPageVariables();
      return;
    }

    this.assignPreviousAndNext();
  }

  get order(): string {
    return this._order;
  }

  get from(): Time {
    return this._from as Time;
  }

  get to(): Time {
    return this._to as Time;
  }

  get previous(): number | null {
    return this._previous ?? null;
  }

  get last(): number {
    return this._last;
  }

  get pages(): number {
    return this.last;
  }

  /** @internal */
  override isCalendar(): boolean {
    return true;
  }

  /** @internal */
  assignEmptyPageVariables(): void {
    this._in = 0;
    this._from = this._to = 0;
    const edge = this._order === "asc" ? this._final : this._initial;
    this._from = this._to = edge;
    this._previous = this._last;
  }

  /** @internal */
  pageAt(time: unknown, options: Options = {}): number {
    let fitTime = inTimeZone.call(time as Time, this._initial.timeZone) as Time;
    const cover = this._initial.compareTo(fitTime)! <= 0 && fitTime.compareTo(this._final)! < 0;
    if (!cover) {
      if (options.fitTime == null || options.fitTime === false) {
        throw new RangeError(
          this,
          "time",
          `in ${String(this._initial)}...${String(this._final)}`,
          time,
        );
      }

      fitTime =
        fitTime.compareTo(this._initial)! < 0 ? this._initial : (this._final.minus(1) as Time);
    }
    const offset = this.pageOffsetAt(fitTime);
    return this._order === "asc" ? offset + 1 : this._last - offset;
  }

  /** @internal */
  assignUnitVariables(): void {
    this._order = this._options.order as string;
    [this._starting, this._ending] = (this._options.period ?? []) as [Time, Time];
    if (
      !(
        this._starting instanceof TimeWithZone &&
        this._ending instanceof TimeWithZone &&
        this._starting.compareTo(this._ending)! <= 0
      )
    ) {
      throw new OptionError(
        this,
        "period",
        "to be an Array of min and max TimeWithZone instances",
        this._options.period,
      );
    }
  }

  /** @internal */
  localize(time: Time, options: Options = {}): string {
    return time.strftime(options.format as string);
  }

  /** @internal */
  timeOffsetFor(page: number): number {
    return this._order === "asc" ? page - 1 : this._last - page;
  }

  /** @internal */
  activePeriod(): [Time, Time] {
    const from = this._from as Time;
    const before = (this._to as Time).minus(1) as Time;
    return [
      this._starting.compareTo(from)! >= 0 ? this._starting : from,
      before.compareTo(this._ending)! <= 0 ? before : this._ending,
    ];
  }

  /** @internal */
  startingTimeFor(_page: number): Time {
    throw new Error("unreachable");
  }

  /** @internal */
  pageOffsetAt(_time: Time): number {
    throw new Error("unreachable");
  }

  static {
    include(this, Rangeable);
    include(this, Shiftable);
    include(this, Pagy.NumericHelpers);
  }
}

Calendar.Unit = Unit;
rbDeclareIvar(Unit, "@initial", "_initial");
rbDeclareIvar(Unit, "@final", "_final");
