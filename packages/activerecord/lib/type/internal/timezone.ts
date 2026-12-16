export interface TimezoneOptions {
  timezone?: "utc" | "local";
  precision?: number;
  scale?: number;
  limit?: number;
}

import { defaultTimezone } from "../../active-record.js";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import type { ValueType } from "@blazetrails/activemodel";

export class Timezone {
  /** @internal */
  declare _timezone?: "utc" | "local";

  get isUtc(): boolean {
    return this.defaultTimezone === "utc";
  }

  get defaultTimezone(): "utc" | "local" {
    return this._timezone ?? defaultTimezone();
  }

  equals(other: ValueType): boolean {
    return (
      rbCallSuper(this, Timezone.prototype.equals, other) === true &&
      this._timezone === ("_timezone" in other ? other._timezone : undefined)
    );
  }
}
