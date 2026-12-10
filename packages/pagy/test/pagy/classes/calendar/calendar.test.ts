import { Gem } from "@blazetrails/ruby-compat/gem";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Calendar, Options } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { local, useZone } from "../../../helpers/time.js";
import { MockApp } from "../../../mocks/app.js";

describe("Pagy::Calendar Specs", () => {
  useTestCase();
  useZone("Etc/GMT+5", "Etc/UTC");

  const period = () => [local(2021, 10, 21), local(2023, 11, 13)] as [never, never];
  const conf = () => {
    const mockAppReq = new MockApp().request;
    const requestHash = {
      baseUrl: mockAppReq.baseUrl,
      path: mockAppReq.path,
      params: { year_page: "2", month_page: "3" },
    };
    return {
      year: { pageKey: "page" } as Options,
      month: {} as Options,
      offset: {} as Options,
      request: new Pagy.Request({ request: requestHash }),
    };
  };

  describe("class methods", () => {
    let originalSpecs: typeof Gem.loadedSpecs;
    beforeEach(() => {
      originalSpecs = Gem.loadedSpecs;
    });
    afterEach(() => {
      Gem.loadedSpecs = originalSpecs;
    });

    it("raises error if rails-i18n not found", async () => {
      Gem.loadedSpecs = {};
      await expect(Pagy.Calendar.localizeWithTrailsI18nGem()).rejects.toThrow(
        Pagy.TrailsI18nLoadError,
      );
    });

    describe("with rails-i18n", () => {
      const I18n = TopLevel.I18n!;
      let originalLoadPath: ReturnType<typeof I18n.loadPath>;

      beforeEach(() => {
        originalLoadPath = [...I18n.loadPath()];
      });

      afterEach(async () => {
        await I18n.setLoadPath(originalLoadPath);
      });

      it("loads locales and prepends module", async () => {
        const localize = Pagy.Calendar.Unit.prototype.localize;
        const fullGemPath = vi.fn(() => "/mock/gem/path");
        const mockSpec = {
          get fullGemPath() {
            return fullGemPath();
          },
        };
        Gem.loadedSpecs = { "rails-i18n": mockSpec as never };

        await Pagy.Calendar.localizeWithTrailsI18nGem("en", "es");

        expect(I18n.loadPath()).toContain("/mock/gem/path/rails/locale/en.yml");
        expect(I18n.loadPath()).toContain("/mock/gem/path/rails/locale/es.yml");

        expect(Pagy.Calendar.Unit.prototype.localize).toBeTypeOf("function");
        expect(Pagy.Calendar.Unit.prototype.localize).not.toBe(localize);

        expect(fullGemPath).toHaveBeenCalledOnce();
      });
    });
  });

  describe("#init (via class proxy)", () => {
    it("initializes nested units correctly", async () => {
      const [calendar, from, to] = await Pagy.Calendar.init(conf(), period());

      expect(calendar).toBeInstanceOf(Pagy.Calendar);
      expect(Object.keys(calendar)).toContain("year");
      expect(Object.keys(calendar)).toContain("month");

      const year = calendar.year!;
      expect(year).toBeInstanceOf(Pagy.Calendar.Year);
      expect(year.page).toBe(2);
      expect(year.from.year).toBe(2022);

      const month = calendar.month!;
      expect(month).toBeInstanceOf(Pagy.Calendar.Month);
      expect(month.page).toBe(3);
      expect(month.from.year).toBe(2022);
      expect(month.from.month).toBe(3);
      expect(from).toEqualRuby(month.from);
      expect(to).toEqualRuby(month.to);
    });
  });

  describe("#create (internal)", () => {
    it("raises InternalError for invalid unit", () => {
      const cal = new Pagy.Calendar();
      cal._conf = { request: null } as never;
      expect(() => cal.create("invalid_unit", {})).toThrow(Pagy.InternalError);
    });
  });

  describe("instance methods", () => {
    const build = async (c = conf()): Promise<Calendar> =>
      (await Pagy.Calendar.init(c, period()))[0];

    it("returns showtime", async () => {
      const calendar = await build();
      expect(calendar.showtime()).toEqualRuby(calendar.month!.from);
    });

    it("generates url_at specific time", async () => {
      const calendar = await build();
      const target = local(2022, 5, 15);
      const url = calendar.urlAt(target);

      expect(url).toContain("year_page=2");
      expect(url).toContain("month_page=5");
      expect(url).toContain("/foo");
    });

    it("removes the offset page param from url_at", async () => {
      const c = conf();
      c.request = new Pagy.Request({
        request: {
          baseUrl: "http://example.com",
          path: "/foo",
          params: { year_page: "2", month_page: "3", page: "4" },
        },
      });
      const calendar = await build(c);
      const url = calendar.urlAt(local(2022, 5, 15));

      expect(url).toBe("/foo?year_page=2&month_page=5");
    });
  });
});
