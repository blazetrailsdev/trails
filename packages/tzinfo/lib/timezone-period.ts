import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import type { Timestamp } from "./timestamp.js";
import { TimestampWithOffset } from "./timestamp-with-offset.js";
import type { TimezoneOffset } from "./timezone-offset.js";
import type { TimezoneTransition } from "./timezone-transition.js";

export class TimezonePeriod {
  readonly offset: TimezoneOffset;

  constructor(offset: TimezoneOffset | null) {
    if (!offset) throw new ArgumentError("offset must be specified");
    this.offset = offset;
  }

  get startTransition(): TimezoneTransition | null {
    return this.raiseNotImplemented("start_transition");
  }

  get endTransition(): TimezoneTransition | null {
    return this.raiseNotImplemented("end_transition");
  }

  get baseUtcOffset(): number {
    return this.offset.baseUtcOffset;
  }

  get utcOffset(): number {
    return this.baseUtcOffset;
  }

  get stdOffset(): number {
    return this.offset.stdOffset;
  }

  get abbreviation(): string {
    return this.offset.abbreviation;
  }

  get abbr(): string {
    return this.abbreviation;
  }

  get zoneIdentifier(): string {
    return this.abbreviation;
  }

  get observedUtcOffset(): number {
    return this.offset.observedUtcOffset;
  }

  get utcTotalOffset(): number {
    return this.observedUtcOffset;
  }

  isDst(): boolean {
    return this.offset.isDst();
  }

  startsAt(): Timestamp | null {
    return this.timestamp(this.startTransition);
  }

  endsAt(): Timestamp | null {
    return this.timestamp(this.endTransition);
  }

  localStartsAt(): TimestampWithOffset | null {
    return this.timestampWithOffset(this.startTransition);
  }

  localEndsAt(): TimestampWithOffset | null {
    return this.timestampWithOffset(this.endTransition);
  }

  /** @internal */
  private raiseNotImplemented(methodName: string): never {
    throw new NotImplementedError(`Subclasses must override ${methodName}`);
  }

  /** @internal */
  private timestamp(transition: TimezoneTransition | null): Timestamp | null {
    return transition ? transition.at() : null;
  }

  /** @internal */
  private timestampWithOffset(transition: TimezoneTransition | null): TimestampWithOffset | null {
    return transition ? TimestampWithOffset.setTimezoneOffset(transition.at(), this.offset) : null;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => TimezonePeriod, null, "TZInfo::TimezonePeriod"]]);
