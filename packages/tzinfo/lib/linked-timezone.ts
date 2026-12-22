import type { DateTime, Time } from "@blazetrails/date";
import type { Timestamp } from "./timestamp.js";
import type { LinkedTimezoneInfo } from "./data-sources/linked-timezone-info.js";
import { InfoTimezone } from "./info-timezone.js";
import { Timezone } from "./timezone.js";
import type { TimezonePeriod } from "./timezone-period.js";
import type { TimezoneTransition } from "./timezone-transition.js";

export class LinkedTimezone extends InfoTimezone {
  /** @internal */
  private readonly linkedTimezone: Timezone;

  constructor(info: LinkedTimezoneInfo) {
    super(info);
    this.linkedTimezone = Timezone.get(info.linkToIdentifier);
  }

  override periodFor(time: Time | DateTime | Timestamp): TimezonePeriod {
    return this.linkedTimezone.periodFor(time);
  }

  override periodsForLocal(localTime: Time | DateTime | Timestamp): TimezonePeriod[] {
    return this.linkedTimezone.periodsForLocal(localTime);
  }

  override transitionsUpTo(
    to: Time | DateTime | Timestamp,
    from: Time | DateTime | Timestamp | null = null,
  ): TimezoneTransition[] {
    return this.linkedTimezone.transitionsUpTo(to, from);
  }

  override canonicalZone(): Timezone {
    return this.linkedTimezone.canonicalZone();
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => LinkedTimezone, null, "TZInfo::LinkedTimezone"]]);
