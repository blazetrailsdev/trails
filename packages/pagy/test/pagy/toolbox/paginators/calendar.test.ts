import { Relation } from "@blazetrails/activerecord";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Calendar, Offset, Options } from "../../../../lib/index.js";
import { Event, rows, useModels } from "../../../helpers/models.js";
import { local } from "../../../helpers/time.js";
import { Calendar as CalendarApp, CalendarCounts } from "../../../mocks/app.js";

type Result = [Calendar, Offset, unknown];

describe("Pagy::CalendarPaginator", () => {
  useModels();

  const collection = () => Event.all();
  const conf = (): Options => ({ period: [local(2021, 10, 21), local(2023, 11, 13)] });

  describe("#paginate", () => {
    it("validates options", async () => {
      const app = new CalendarApp();
      await expect(
        app.pagy("calendar", collection(), { year: conf(), foo: "bar" }),
      ).rejects.toThrow(ArgumentError);
    });

    it("paginates with defaults (MockApp::Calendar)", async () => {
      const app = new CalendarApp({ params: { year_page: "2" } });
      const [calendar, pagy, records] = (await app.pagy("calendar", collection(), {
        year: conf(),
      })) as Result;

      expect(calendar).toBeInstanceOf(Pagy.Calendar);
      expect(calendar.year).toBeInstanceOf(Pagy.Calendar.Year);
      expect(calendar.year!.page).toBe(2);

      expect(pagy).toBeInstanceOf(Pagy.Offset);
      expect(records).toBeInstanceOf(Relation);

      for (const r of await rows<{ time: { year: number } }>(records)) {
        expect(r.time.year).toBe(2022);
      }
    });

    it("serves page 1 for a malformed unit page param", async () => {
      for (const page of ["abc", "0", "-1"]) {
        const [calendar] = (await new CalendarApp({ params: { year_page: page } }).pagy(
          "calendar",
          collection(),
          { year: conf() },
        )) as Result;

        expect(calendar.year!.page).toBe(1);
      }
    });

    it("handles disabled: true", async () => {
      const app = new CalendarApp();
      const [calendar, pagy, records] = (await app.pagy("calendar", collection(), {
        year: conf(),
        disabled: true,
      })) as Result;

      expect(calendar).toBeNull();
      expect(pagy).toBeInstanceOf(Pagy.Offset);
      expect(await (records as { count(): Promise<number> }).count()).toBe(20);
    });

    it("handles pagy_calendar_counts callback", async () => {
      const app = new CalendarCounts();
      const [calendar] = (await app.pagy("calendar", collection(), { year: conf() })) as Result;

      const counts = calendar.year!._options.counts as number[];
      expect(counts).not.toBeNull();
      expect(counts).toBeInstanceOf(Array);
      expect(counts.length).toBe(3);
      expect(counts.reduce((sum, count) => sum + count, 0)).toBe(504);
    });

    it("handles missing pagy_calendar_counts", async () => {
      const app = new CalendarApp();
      const [calendar] = (await app.pagy("calendar", collection(), { year: conf() })) as Result;

      const counts = calendar.year!._options.counts;
      expect(counts ?? null).toBeNull();
    });
  });

  describe("offset page param in the calendar links", () => {
    const unitParams = { year_page: "2", month_page: "3" };
    const cleanUrl = "/foo?year_page=2&month_page=5";

    async function linksFor(
      params: Record<string, unknown>,
      offset: Options = {},
    ): Promise<[string[], Offset]> {
      const [calendar, pagy] = (await new CalendarApp({ params }).pagy("calendar", collection(), {
        year: {},
        month: {},
        offset,
      })) as Result;
      const urls = [calendar.month!.composePageUrl(5), calendar.urlAt(local(2022, 5, 15))];
      return [urls.map((url) => CGI.unescape(url)), pagy];
    }

    it("drops it with the page_key set in the Pagy::OPTIONS", async () => {
      Pagy.OPTIONS.pageKey = "p";
      try {
        const [urls, pagy] = await linksFor({ ...unitParams, p: "2" }, { limit: 2 });

        expect(pagy.page).toBe(2);
        expect(urls).toEqual([cleanUrl, cleanUrl]);
      } finally {
        delete Pagy.OPTIONS.pageKey;
      }
    });

    it("drops it with the root_key, keeping the other nested params and the request params", async () => {
      const [urls, pagy] = await linksFor(
        { ...unitParams, r: { page: "2", foo: "bar" } },
        { rootKey: "r", limit: 2 },
      );

      expect(pagy.page).toBe(2);
      expect(urls).toEqual([`${cleanUrl}&r[foo]=bar`, `${cleanUrl}&r[foo]=bar`]);
      expect(CGI.unescape(pagy.composePageUrl(3))).toBe(
        "/foo?year_page=2&month_page=3&r[page]=3&r[foo]=bar",
      );
    });

    it("drops the root param left empty", async () => {
      const [urls] = await linksFor({ ...unitParams, r: { page: "2" } }, { rootKey: "r" });

      expect(urls).toEqual([cleanUrl, cleanUrl]);
    });

    it("handles a missing or non-Hash root param", async () => {
      let [urls] = await linksFor(unitParams, { rootKey: "r" });

      expect(urls).toEqual([cleanUrl, cleanUrl]);

      const result = await linksFor({ ...unitParams, r: "2" }, { rootKey: "r" });
      urls = result[0];
      const pagy = result[1];

      expect(pagy.page).toBe(1);
      expect(urls).toEqual([`${cleanUrl}&r=2`, `${cleanUrl}&r=2`]);
    });

    it("drops it with jsonapi and a custom page_key", async () => {
      const params = { year_number: "2", month_number: "3", page: { number: "2", size: "2" } };
      const [urls, pagy] = await linksFor(params, {
        jsonapi: true,
        pageKey: "number",
        limitKey: "size",
        clientLimit: 10,
      });

      expect(pagy.page).toBe(2);
      expect(urls).toEqual([
        "/foo?year_number=2&month_number=5&page[size]=2",
        "/foo?year_number=2&month_number=5&page[size]=2",
      ]);
    });
  });
});
