import { describe, expect, it } from "vitest";

import { useTestCase } from "../../../helpers/models.js";
import { StubPagy } from "../../../helpers/stub.js";
import type { Vars } from "../../../helpers/stub.js";

describe("Pagy#headers_hash", () => {
  useTestCase();

  class PagyClass extends StubPagy {
    _urls: Record<string, string>;

    constructor(vars: Vars & { urls?: Record<string, string> } = {}) {
      super({
        options: vars.options || {},
        page: vars.page,
        limit: vars.limit,
        last: vars.last,
        count: vars.count,
      });
      this._urls = vars.urls || { first: "http://example.com/1", next: "http://example.com/3" };
    }

    override isCalendar(): boolean {
      return this._options.calendar as boolean;
    }

    override urlsHash(): Record<string, string> {
      return this._urls;
    }
  }

  it("returns default headers", () => {
    const pagy = new PagyClass({ page: 2, limit: 20, last: 5, count: 100 });
    const headers = pagy.headersHash();

    expect(headers["link"]).toBe(
      '<http://example.com/1>; rel="first", <http://example.com/3>; rel="next"',
    );
    expect(headers["current-page"]).toBe("2");
    expect(headers["page-limit"]).toBe("20");
    expect(headers["total-pages"]).toBe("5");
    expect(headers["total-count"]).toBe("100");
  });

  it('uses rel="prev" for the :previous url', () => {
    const pagy = new PagyClass({
      page: 2,
      urls: { first: "http://example.com/1", previous: "http://example.com/1" },
    });
    const headers = pagy.headersHash();

    expect(headers["link"]).toBe(
      '<http://example.com/1>; rel="first", <http://example.com/1>; rel="prev"',
    );
  });

  it("omits limit if calendar", () => {
    const pagy = new PagyClass({ page: 1, limit: 20, count: 100, options: { calendar: true } });
    const headers = pagy.headersHash();

    expect(Object.keys(headers)).not.toContain("page-limit");
    expect(headers["total-count"]).toBe("100");
  });

  it("omits total-pages and total-count if count is nil", () => {
    const pagy = new PagyClass({ page: 1, limit: 20, last: 5, count: null });
    const headers = pagy.headersHash();

    expect(Object.keys(headers)).not.toContain("total-pages");
    expect(Object.keys(headers)).not.toContain("total-count");
  });

  it("uses custom headers map", () => {
    const pagy = new PagyClass({ page: 2, limit: 20 });
    const customMap = { page: "X-Page", limit: "X-Limit" };
    const headers = pagy.headersHash({ headersMap: customMap });

    expect(headers["X-Page"]).toBe("2");
    expect(headers["X-Limit"]).toBe("20");
    expect(Object.keys(headers)).not.toContain("current-page");
  });

  it("ignores nil names in headers map", () => {
    const pagy = new PagyClass({ page: 2 });
    const customMap = { page: null };
    const headers = pagy.headersHash({ headersMap: customMap });

    expect(Object.keys(headers)).toEqual(["link"]);
  });
});
