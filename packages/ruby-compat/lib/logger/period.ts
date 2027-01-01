import { ArgumentError } from "../argument-error.js";
import { rbInspect } from "../object.js";

const SiD = 24 * 60 * 60;

/**
 * Ruby stdlib `Logger::Period` (`vendor/ruby/v3.3.11/lib/logger/period.rb:4`). A
 * Ruby Time is a JS `Date` here, and `Time.mktime` its local constructor.
 *
 * @noRailsEquivalent PERMANENT
 */
export const Period = {
  /** @noRailsEquivalent PERMANENT */
  SiD,

  /** @noRailsEquivalent PERMANENT */
  nextRotateTime(now: Date, shiftAge: unknown): Date {
    let t: Date;
    switch (shiftAge) {
      case "daily":
        t = new Date(+new Date(now.getFullYear(), now.getMonth(), now.getDate()) + SiD * 1000);
        break;
      case "weekly":
        t = new Date(
          +new Date(now.getFullYear(), now.getMonth(), now.getDate()) +
            SiD * (7 - now.getDay()) * 1000,
        );
        break;
      case "monthly":
        t = new Date(+new Date(now.getFullYear(), now.getMonth(), 1) + SiD * 32 * 1000);
        return new Date(t.getFullYear(), t.getMonth(), 1);
      case "now":
      case "everytime":
        return now;
      default:
        throw new ArgumentError(
          `invalid :shift_age ${rbInspect(shiftAge)}, should be daily, weekly, monthly, or everytime`,
        );
    }
    if (t.getHours() !== 0 || t.getMinutes() !== 0 || t.getSeconds() !== 0) {
      const hour = t.getHours();
      t = new Date(t.getFullYear(), t.getMonth(), t.getDate());
      if (hour > 12) t = new Date(+t + SiD * 1000);
    }
    return t;
  },

  /** @noRailsEquivalent PERMANENT */
  previousPeriodEnd(now: Date, shiftAge: unknown): Date {
    let t: Date;
    switch (shiftAge) {
      case "daily":
        t = new Date(
          +new Date(now.getFullYear(), now.getMonth(), now.getDate()) - (SiD / 2) * 1000,
        );
        break;
      case "weekly":
        t = new Date(
          +new Date(now.getFullYear(), now.getMonth(), now.getDate()) -
            (SiD * now.getDay() + SiD / 2) * 1000,
        );
        break;
      case "monthly":
        t = new Date(+new Date(now.getFullYear(), now.getMonth(), 1) - (SiD / 2) * 1000);
        break;
      case "now":
      case "everytime":
        return now;
      default:
        throw new ArgumentError(
          `invalid :shift_age ${rbInspect(shiftAge)}, should be daily, weekly, monthly, or everytime`,
        );
    }
    return new Date(t.getFullYear(), t.getMonth(), t.getDate(), 23, 59, 59);
  },
};
