import { beforeEach, describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { StubPagy } from "../../../helpers/stub.js";
import type { Vars } from "../../../helpers/stub.js";

describe("Pagy#data_hash", () => {
  useTestCase();

  class PagyClass extends StubPagy {
    declare _options: Record<string, unknown>;

    constructor(vars: Vars = {}) {
      super({
        options: vars.options || {},
        count: vars.count || 100,
        page: vars.page || 3,
        limit: vars.limit || 20,
        last: vars.last || 5,
        in: vars.in || 20,
        from: vars.from || 41,
        to: vars.to || 60,
        previous: vars.previous || 2,
        next: vars.next || 4,
      });
    }

    override composePageUrl(page: unknown): string {
      return `https://example.com/foo?page=${String(page || 1)}`;
    }

    override isCalendar(): boolean {
      return this._options.calendar as boolean;
    }
  }

  let pagy: PagyClass;
  beforeEach(() => {
    pagy = new PagyClass();
  });

  it("returns default data hash", () => {
    const data = pagy.dataHash();

    expect(data.count).toBe(100);
    expect(data.page).toBe(3);
    expect(data.previous).toBe(2);
    expect(data.next).toBe(4);

    const base = "https://example.com/foo?page=";
    expect(data.urlTemplate).toBe(`${base}${Pagy.PAGE_TOKEN}`);
    expect(data.pageUrl).toBe(`${base}3`);
    expect(data.currentUrl).toBe(`${base}3`);
    expect(data.firstUrl).toBe(`${base}1`);
    expect(data.previousUrl).toBe(`${base}2`);
    expect(data.nextUrl).toBe(`${base}4`);
    expect(data.lastUrl).toBe(`${base}5`);
  });

  it("filters count and limit for calendar", () => {
    pagy._options.calendar = true;
    const data = pagy.dataHash();

    expect(Object.keys(data)).not.toContain("count");
    expect(Object.keys(data)).not.toContain("limit");
    expect(data.page).toBe(3);
  });

  it("respects passed data_keys", () => {
    const keys = ["page", "limit"];
    const data = pagy.dataHash({ dataKeys: keys });

    expect(Object.keys(data).sort()).toEqual(["limit", "page"]);
  });

  it("raises OptionError for unknown keys", () => {
    expect(() => pagy.dataHash({ dataKeys: ["unknownKey"] })).toThrow(Pagy.OptionError);
  });

  it("omits nil values (compacts)", () => {
    pagy.previous = null;
    pagy.next = null;
    pagy.last = null;

    const data = pagy.dataHash();

    expect(Object.keys(data)).not.toContain("previous");
    expect(Object.keys(data)).not.toContain("previousUrl");
    expect(Object.keys(data)).not.toContain("next");
    expect(Object.keys(data)).not.toContain("nextUrl");
    expect(Object.keys(data)).not.toContain("last");
    expect(Object.keys(data)).not.toContain("lastUrl");
  });
});
