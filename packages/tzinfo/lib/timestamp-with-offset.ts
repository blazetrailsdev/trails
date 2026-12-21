import type { DateTime, Time } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include } from "@blazetrails/ruby-compat/include";
import { DateTimeWithOffset } from "./datetime-with-offset.js";
import { TimeWithOffset } from "./time-with-offset.js";
import { Timestamp } from "./timestamp.js";
import type { TimezoneOffset } from "./timezone-offset.js";
import { WithOffset } from "./with-offset.js";

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include WithOffset`; the class/interface merge is how the mixin surfaces on the type side. */
export interface TimestampWithOffset extends WithOffset {}

export class TimestampWithOffset extends Timestamp {
  timezoneOffset: TimezoneOffset | null = null;

  static setTimezoneOffset(
    timestamp: Timestamp | null,
    timezoneOffset: TimezoneOffset | null,
  ): TimestampWithOffset {
    if (!timestamp) throw new ArgumentError("timestamp must be specified");
    if (!timezoneOffset) throw new ArgumentError("timezone_offset must be specified");
    return (
      this.newBang(
        timestamp.value,
        timestamp.subSecond,
        timezoneOffset.observedUtcOffset,
      ) as TimestampWithOffset
    ).setTimezoneOffset(timezoneOffset);
  }

  setTimezoneOffset(timezoneOffset: TimezoneOffset | null): this {
    if (!timezoneOffset) throw new ArgumentError("timezone_offset must be specified");
    if (this.isUtc() || this.utcOffset !== timezoneOffset.observedUtcOffset) {
      throw new ArgumentError("timezone_offset.observed_utc_offset does not match self.utc_offset");
    }
    this.timezoneOffset = timezoneOffset;
    return this;
  }

  override toTime(): Time {
    const to = this.timezoneOffset;
    if (to) {
      return (this.newTime(TimeWithOffset) as TimeWithOffset).setTimezoneOffset(to);
    } else {
      return super.toTime();
    }
  }

  override toDatetime(): DateTime {
    const to = this.timezoneOffset;
    if (to) {
      return (this.newDatetime(DateTimeWithOffset) as DateTimeWithOffset).setTimezoneOffset(to);
    } else {
      return super.toDatetime();
    }
  }
}

include(TimestampWithOffset, WithOffset);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => TimestampWithOffset, null, "TZInfo::TimestampWithOffset"]]);
