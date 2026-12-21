import { DateTime, Time } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include } from "@blazetrails/ruby-compat/include";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { DateTimeWithOffset } from "./datetime-with-offset.js";
import type { TimezoneOffset } from "./timezone-offset.js";
import { WithOffset } from "./with-offset.js";

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include WithOffset`; the class/interface merge is how the mixin surfaces on the type side. */
export interface TimeWithOffset extends Omit<WithOffset, "strftime"> {}

export class TimeWithOffset extends Time {
  timezoneOffset: TimezoneOffset | null = null;

  setTimezoneOffset(timezoneOffset: TimezoneOffset | null): this {
    if (!timezoneOffset) throw new ArgumentError("timezone_offset must be specified");
    this.localtime(timezoneOffset.observedUtcOffset);
    this.timezoneOffset = timezoneOffset;
    return this;
  }

  override isDst(): boolean {
    const to = this.timezoneOffset;
    return to ? to.isDst() : super.isdst;
  }

  override get isdst(): boolean {
    return this.isDst();
  }

  override getlocal(utcOffset: number | string | object | null = null): Time {
    const result = super.getlocal(utcOffset);
    if (result instanceof TimeWithOffset) result.clearTimezoneOffset();
    return result;
  }

  override gmtime(): this {
    super.gmtime();
    this.timezoneOffset = null;
    return this;
  }

  override localtime(utcOffset: number | string | object | null = null): this {
    super.localtime(utcOffset);
    this.timezoneOffset = null;
    return this;
  }

  override round(ndigits = 0): Time {
    return this.ifTimezoneOffset(super.round(ndigits), (o, t) => {
      const subsec = t.subsec;
      return (
        (this.constructor as typeof TimeWithOffset).at(
          t.toI(),
          subsec instanceof Rational ? subsec.mul(1_000_000) : subsec * 1_000_000,
        ) as TimeWithOffset
      ).setTimezoneOffset(o);
    });
  }

  override toA(): ReturnType<Time["toA"]> {
    return this.ifTimezoneOffset(super.toA(), (o, a) => {
      a[8] = o.isDst();
      a[9] = o.abbreviation;
      return a;
    });
  }

  override utc(): this {
    super.utc();
    this.timezoneOffset = null;
    return this;
  }

  override get zone(): string | object | null {
    const to = this.timezoneOffset;
    return to ? to.abbreviation : super.zone;
  }

  override toDatetime(): DateTime {
    return this.ifTimezoneOffset(super.toDatetime(), (o, dt) => {
      const offset = dt.offset;
      let result: DateTime = DateTimeWithOffset.jd(
        new Rational(dt.jd, 1).add(dt.dayFraction).add(offset.mul(-1)),
      );
      if (!offset.isZero()) result = result.newOffset(offset);
      return (result as DateTimeWithOffset).setTimezoneOffset(o);
    });
  }

  /** @internal */
  clearTimezoneOffset(): this {
    this.timezoneOffset = null;
    return this;
  }
}

include(TimeWithOffset, WithOffset);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => TimeWithOffset, null, "TZInfo::TimeWithOffset"]]);
