import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { Timestamp } from "./timestamp.js";
import { TimestampWithOffset } from "./timestamp-with-offset.js";
import type { TimezoneOffset } from "./timezone-offset.js";

export class TimezoneTransition {
  readonly offset: TimezoneOffset;

  readonly previousOffset: TimezoneOffset;

  readonly timestampValue: number;

  constructor(offset: TimezoneOffset, previousOffset: TimezoneOffset, timestampValue: number) {
    this.offset = offset;
    this.previousOffset = previousOffset;
    this.timestampValue = timestampValue;
  }

  at(): Timestamp {
    return Timestamp.utc(this.timestampValue);
  }

  localEndAt(): TimestampWithOffset {
    return new TimestampWithOffset(
      this.timestampValue,
      0,
      this.previousOffset.observedUtcOffset,
    ).setTimezoneOffset(this.previousOffset);
  }

  localStartAt(): TimestampWithOffset {
    return new TimestampWithOffset(
      this.timestampValue,
      0,
      this.offset.observedUtcOffset,
    ).setTimezoneOffset(this.offset);
  }

  equals(tti: unknown): boolean {
    return (
      tti instanceof TimezoneTransition &&
      this.offset.equals(tti.offset) &&
      this.previousOffset.equals(tti.previousOffset) &&
      this.timestampValue === tti.timestampValue
    );
  }

  eql(other: unknown): boolean {
    return this.equals(other);
  }

  hash(): number {
    return rbHash([this.offset, this.previousOffset, this.timestampValue]);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => TimezoneTransition, null, "TZInfo::TimezoneTransition"]]);
