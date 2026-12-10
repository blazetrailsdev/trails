import { HashWithIndifferentAccess } from "@blazetrails/activesupport";
import { MockRequest, Request } from "@blazetrails/rack";
import { include } from "@blazetrails/ruby-compat/include";
import type { Included } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Range } from "@blazetrails/ruby-compat/range";

import { Pagy } from "../../lib/index.js";
import type { Time } from "../../lib/classes/calendar/unit.js";

interface MockAppOptions {
  url?: string;
  method?: string;
  params?: Record<string, unknown>;
  cookies?: Record<string, string>;
  headers?: Record<string, string>;
  indifferentAccess?: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging
export interface MockApp extends Included<typeof Pagy.Method> {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class MockApp {
  readonly request: Request;
  readonly params: unknown;

  constructor({
    url = "http://example.com:3000/foo",
    method = "get",
    params = { page: 3 },
    cookies = {},
    headers = {},
    indifferentAccess = true,
  }: MockAppOptions = {}) {
    const envOpts: Record<string, unknown> = { ":method": method.toUpperCase(), ":params": params };
    if (Object.keys(cookies).length > 0) {
      envOpts["HTTP_COOKIE"] = Object.entries(cookies)
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");
    }
    Object.assign(envOpts, headers);
    const env = MockRequest.envFor(url, envOpts);
    this.request = new Request(env);
    const rackParams = this.request.params;
    this.params = indifferentAccess ? new HashWithIndifferentAccess(rackParams) : rackParams;
  }

  testI18nCall(): unknown {
    return TopLevel.I18n!.t("test");
  }
}
include(MockApp, Pagy.Method);

interface TimeCollection {
  minimum(column: string): Promise<{ inTimeZone(): Time }>;
  maximum(column: string): Promise<{ inTimeZone(): Time }>;
  where(conditions: Record<string, unknown>): TimeCollection;
  toArray(): Promise<{ time: Time }[]>;
}

export class Calendar extends MockApp {
  async pagyCalendarPeriod(collection: TimeCollection): Promise<[Time, Time]> {
    const starting = await collection.minimum("time");
    const ending = await collection.maximum("time");
    return [starting.inTimeZone(), ending.inTimeZone()];
  }

  pagyCalendarFilter(collection: TimeCollection, from: Time, to: Time): TimeCollection {
    return collection.where({ time: new Range(from, to, true) });
  }
}

const STEPS: Record<string, Record<string, number>> = {
  year: { years: 1 },
  quarter: { months: 3 },
  month: { months: 1 },
  week: { weeks: 1 },
  day: { days: 1 },
};

interface Seconds {
  toF(): number;
}
type Advancing = Time & Seconds & { advance(options: Record<string, number>): Advancing };

export class CalendarCounts extends Calendar {
  async pagyCalendarCounts(
    collection: TimeCollection,
    unit: string,
    from: Time,
    to: Time,
  ): Promise<number[]> {
    const records = await collection.where({ time: new Range(from, to, true) }).toArray();
    const times = records.map((record) => (record.time as unknown as Seconds).toF());
    const counts: number[] = [];
    let start = from as Advancing;
    while (start.toF() < (to as unknown as Seconds).toF()) {
      const ending = start.advance(STEPS[unit]);
      counts.push(times.filter((time) => time >= start.toF() && time < ending.toF()).length);
      start = ending;
    }
    return counts;
  }
}

export class CalendarCountsSkip extends Calendar {
  pagyCalendarCounts(): null {
    return null;
  }
}
