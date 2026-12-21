import { Date, DateTime, Time } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include } from "@blazetrails/ruby-compat/include";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { TimeWithOffset } from "./time-with-offset.js";
import type { TimezoneOffset } from "./timezone-offset.js";
import { WithOffset } from "./with-offset.js";

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include WithOffset`; the class/interface merge is how the mixin surfaces on the type side. */
export interface DateTimeWithOffset extends Omit<WithOffset, "strftime"> {}

export class DateTimeWithOffset extends DateTime {
  timezoneOffset: TimezoneOffset | null = null;

  setTimezoneOffset(timezoneOffset: TimezoneOffset | null): this {
    if (!timezoneOffset) throw new ArgumentError("timezone_offset must be specified");
    if (this.offset.mul(86400).cmp(timezoneOffset.observedUtcOffset) !== 0) {
      throw new ArgumentError("timezone_offset.observed_utc_offset does not match self.utc_offset");
    }
    this.timezoneOffset = timezoneOffset;
    return this;
  }

  override toTime(): Time {
    return this.ifTimezoneOffset(super.toTime(), (o, t) => {
      const subsec = t.subsec;
      return (
        TimeWithOffset.at(
          t.toI(),
          subsec instanceof Rational ? subsec.mul(1_000_000) : subsec * 1_000_000,
        ) as TimeWithOffset
      ).setTimezoneOffset(o);
    });
  }

  override downto(min: Date): Generator<this>;
  override downto(min: Date, block: (date: this) => void): this;
  override downto(min: Date, block?: (date: this) => void): this | Generator<this> {
    if (block) {
      return super.downto(min, (dt) => block(dt.clearTimezoneOffset()));
    } else {
      const enumerator = super.downto(min);
      return (function* () {
        for (const dt of enumerator) yield dt.clearTimezoneOffset();
      })();
    }
  }

  override england(): this {
    return this.ifTimezoneOffset(super.england(), (o, dt) => dt.setTimezoneOffset(o));
  }

  override gregorian(): this {
    return this.ifTimezoneOffset(super.gregorian(), (o, dt) => dt.setTimezoneOffset(o));
  }

  override italy(): this {
    return this.ifTimezoneOffset(super.italy(), (o, dt) => dt.setTimezoneOffset(o));
  }

  override julian(): this {
    return this.ifTimezoneOffset(super.julian(), (o, dt) => dt.setTimezoneOffset(o));
  }

  override newStart(start: number = Date.ITALY): this {
    return this.ifTimezoneOffset(super.newStart(start), (o, dt) => dt.setTimezoneOffset(o));
  }

  override step(limit: Date, step?: number | bigint | Rational): Generator<this>;
  override step(
    limit: Date,
    step: number | bigint | Rational | undefined,
    block: (date: this) => void,
  ): this;
  override step(
    limit: Date,
    step: number | bigint | Rational = 1,
    block?: (date: this) => void,
  ): this | Generator<this> {
    if (block) {
      return super.step(limit, step, (dt) => block(dt.clearTimezoneOffset()));
    } else {
      const enumerator = super.step(limit, step);
      return (function* () {
        for (const dt of enumerator) yield dt.clearTimezoneOffset();
      })();
    }
  }

  override upto(max: Date): Generator<this>;
  override upto(max: Date, block: (date: this) => void): this;
  override upto(max: Date, block?: (date: this) => void): this | Generator<this> {
    if (block) {
      return super.upto(max, (dt) => block(dt.clearTimezoneOffset()));
    } else {
      const enumerator = super.upto(max);
      return (function* () {
        for (const dt of enumerator) yield dt.clearTimezoneOffset();
      })();
    }
  }

  /** @internal */
  clearTimezoneOffset(): this {
    this.timezoneOffset = null;
    return this;
  }
}

include(DateTimeWithOffset, WithOffset);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => DateTimeWithOffset, null, "TZInfo::DateTimeWithOffset"]]);
