import { numericDiv, numericMul, numericPlus } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import type { Duration, DurationParts } from "../duration.js";
import { SECONDS_PER_DAY, SECONDS_PER_WEEK } from "../duration.js";

const DATE_COMPONENTS: (keyof DurationParts)[] = ["years", "months", "days"];

export class ISO8601Serializer {
  private duration: Duration;
  private precision: number | null;

  constructor(duration: Duration, { precision = null }: { precision?: number | null } = {}) {
    this.duration = duration;
    this.precision = precision;
  }

  serialize(): string {
    const parts = this.normalize();
    if (Object.keys(parts).length === 0) return "PT0S";

    let output = "P";
    if ("years" in parts) output += `${rbObjAsString(parts.years)}Y`;
    if ("months" in parts) output += `${rbObjAsString(parts.months)}M`;
    if ("days" in parts) output += `${rbObjAsString(parts.days)}D`;
    if ("weeks" in parts) output += `${rbObjAsString(parts.weeks)}W`;
    let time = "";
    if ("hours" in parts) time += `${rbObjAsString(parts.hours)}H`;
    if ("minutes" in parts) time += `${rbObjAsString(parts.minutes)}M`;
    if ("seconds" in parts) {
      time += `${this.formatSeconds(parts.seconds as number)}S`;
    }
    if (time !== "") output += `T${time}`;
    return output;
  }

  /** @missingRailsCall new — PERMANENT */
  private normalize(): Partial<DurationParts> {
    const parts: Partial<DurationParts> = {};
    for (const [k, v] of Object.entries(this.duration._parts()) as [
      keyof DurationParts,
      number,
    ][]) {
      if (!rbEqual(v, 0)) parts[k] = numericPlus(parts[k] ?? 0, v) as number;
    }

    if (this.isWeekMixedWithDate(parts)) {
      const weeks = parts.weeks as number;
      delete parts.weeks;
      parts.days = numericPlus(
        parts.days ?? 0,
        numericDiv(numericMul(weeks, SECONDS_PER_WEEK), SECONDS_PER_DAY),
      ) as number;
    }

    return parts;
  }

  private isWeekMixedWithDate(parts: Partial<DurationParts>): boolean {
    return "weeks" in parts && DATE_COMPONENTS.some((component) => component in parts);
  }

  private formatSeconds(seconds: number): string {
    if (this.precision != null) {
      return seconds.toFixed(this.precision);
    } else {
      return rbObjAsString(seconds);
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ISO8601Serializer, null, "ActiveSupport::Duration::ISO8601Serializer"]]);
