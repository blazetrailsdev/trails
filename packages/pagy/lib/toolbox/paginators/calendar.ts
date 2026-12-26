import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect, rbObjRespondTo } from "@blazetrails/ruby-compat/object";

import { Calendar } from "../../classes/calendar/calendar.js";
import type { CalendarConf } from "../../classes/calendar/calendar.js";
import type { Time } from "../../classes/calendar/unit.js";
import { Pagy } from "../../pagy.js";
import type { Options } from "../../pagy.js";

export interface CalendarContext {
  pagy(paginator: string, collection: unknown, options?: Options): Promise<unknown>;
  pagyCalendarPeriod(collection: unknown): Promise<[Time, Time]> | [Time, Time];
  pagyCalendarCounts?(collection: unknown, unit: string, from: Time, to: Time): unknown;
  pagyCalendarFilter(collection: unknown, from: Time, to: Time): unknown;
}

export const CalendarPaginator = {
  async paginate(
    context: CalendarContext,
    collection: unknown,
    config: CalendarConf,
  ): Promise<[Calendar | null, Pagy, unknown]> {
    const allowedOptions = [...Calendar.UNITS, "offset", "disabled", "request"];

    if (!(
      typeof config === "object" &&
      config !== null &&
      Object.getPrototypeOf(config) === Object.prototype &&
      Object.keys(config).filter((k) => !allowedOptions.includes(k)).length === 0
    )) {
      throw new ArgumentError(`keys must be in ${rbInspect(allowedOptions.map((o) => `:${o}`))}`);
    }

    if (config.offset == null || (config.offset as unknown) === false) config.offset = {};

    let calendar: Calendar | null = null;
    if (config.disabled == null || config.disabled === false) {
      const period = await context.pagyCalendarPeriod(collection);
      let from: Time, to: Time;
      [calendar, from, to] = await Calendar.init(config, period, (unit, unitPeriod) => {
        if (rbObjRespondTo(context, "pagyCalendarCounts")) {
          return context.pagyCalendarCounts!(collection, unit, ...unitPeriod);
        }
        return null;
      });

      collection = context.pagyCalendarFilter(collection, from, to);
    }

    const [pagy, records] = (await context.pagy("offset", collection, config.offset)) as [
      Pagy,
      unknown,
    ];
    return [calendar, pagy, records];
  },
};

Pagy.CalendarPaginator = CalendarPaginator;
