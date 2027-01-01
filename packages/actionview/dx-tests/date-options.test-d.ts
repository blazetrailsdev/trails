import type { DateSelectOptions, FormBuilder } from "@blazetrails/actionview";
import type {
  dateSelect,
  datetimeSelect,
  selectDate,
  selectYear,
  timeSelect,
} from "@blazetrails/actionview/helpers/date-helper";
import { describe, expectTypeOf, it } from "vitest";

declare const f: FormBuilder;
declare const view: {
  dateSelect: OmitThisParameter<typeof dateSelect>;
  datetimeSelect: OmitThisParameter<typeof datetimeSelect>;
  timeSelect: OmitThisParameter<typeof timeSelect>;
  selectDate: OmitThisParameter<typeof selectDate>;
  selectYear: OmitThisParameter<typeof selectYear>;
};
declare const untyped: Record<string, unknown>;

describe("the options of a date select helper", () => {
  it("takes the keys DateTimeSelector reads, and any HTML attribute after them", () => {
    view.dateSelect("post", "writtenOn", { order: ["day", "month", "year"], startYear: 2020 });
    view.dateSelect("post", "writtenOn", { includeBlank: true }, { "hx-get": "/search" });
    view.datetimeSelect("post", "writtenOn", { ampm: true, minuteStep: 15 });
    view.timeSelect("post", "startsAt", { includeSeconds: true });
    view.selectDate(null, { prefix: "payday", discardDay: true });
    view.selectYear(2020, { startYear: 2020, endYear: 2030 }, { class: "year" });
    f.dateSelect("writtenOn", { order: ["day", "month", "year"], startYear: 2020 });
    f.datetimeSelect("writtenOn", { ampm: true });
    f.timeSelect("startsAt", { includeSeconds: true });
  });

  it("takes each form of prompt, withCssClasses and useMonthNames", () => {
    f.dateSelect("writtenOn", { prompt: true });
    f.dateSelect("writtenOn", { prompt: "Pick one" });
    f.dateSelect("writtenOn", { prompt: { day: "Day", month: "Month", year: "Year" } });
    f.dateSelect("writtenOn", { withCssClasses: true });
    f.dateSelect("writtenOn", { withCssClasses: { year: "y", month: "m" } });
    f.dateSelect("writtenOn", { useMonthNames: ["Januar", "Februar"] });
  });

  it("rejects a wrong value, and a key it drops", () => {
    // @ts-expect-error startYear is a number
    f.dateSelect("writtenOn", { startYear: "x" });
    // @ts-expect-error startYear is a number
    view.dateSelect("post", "writtenOn", { startYear: "x" });
    // @ts-expect-error DateTimeSelector reads startYear
    f.dateSelect("writtenOn", { startYeer: 2020 });
    // @ts-expect-error order is a list of parts
    f.dateSelect("writtenOn", { order: ["week"] });
  });

  it("accepts a variable whose keys are not known", () => {
    view.dateSelect("post", "writtenOn", untyped, untyped);
    f.dateSelect("writtenOn", untyped, untyped);
    f.timeSelect("startsAt", untyped, untyped);
    f.datetimeSelect("writtenOn", untyped, untyped);
    expectTypeOf<DateSelectOptions>().toExtend<Record<string, unknown>>();
  });
});
