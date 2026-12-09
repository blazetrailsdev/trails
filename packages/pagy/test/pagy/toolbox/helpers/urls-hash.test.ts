import { describe, expect, it } from "vitest";

import { useTestCase } from "../../../helpers/models.js";
import { StubPagy } from "../../../helpers/stub.js";
import type { Vars } from "../../../helpers/stub.js";

describe("Pagy#urls_hash", () => {
  useTestCase();

  class PagyClass extends StubPagy {
    constructor(vars: Vars = {}) {
      super({ ...vars, options: vars.options || {} });
    }

    override composePageUrl(page: unknown): string {
      return `https://example.com/${String(page || 1)}`;
    }
  }

  it("returns full hash when all pages exist", () => {
    const pagy = new PagyClass({ previous: 1, next: 3, count: 100, last: 5 });
    const hash = pagy.urlsHash();

    expect(hash.first).toBe("https://example.com/1");
    expect(hash.previous).toBe("https://example.com/1");
    expect(hash.next).toBe("https://example.com/3");
    expect(hash.last).toBe("https://example.com/5");
  });

  it("omits previous when nil (first page)", () => {
    const pagy = new PagyClass({ previous: null, next: 2, count: 10, last: 5 });
    const hash = pagy.urlsHash();

    expect(Object.keys(hash)).not.toContain("previous");
    expect(hash.first).toBe("https://example.com/1");
    expect(hash.next).toBe("https://example.com/2");
  });

  it("omits next when nil (last page)", () => {
    const pagy = new PagyClass({ previous: 4, next: null, count: 10, last: 5 });
    const hash = pagy.urlsHash();

    expect(Object.keys(hash)).not.toContain("next");
    expect(hash.previous).toBe("https://example.com/4");
  });

  it("omits last when count is nil (unknown count)", () => {
    const pagy = new PagyClass({ previous: 1, next: 3, count: null, last: 5 });
    const hash = pagy.urlsHash();

    expect(Object.keys(hash)).not.toContain("last");
    expect(hash.next).toBe("https://example.com/3");
  });

  it("uses the :prev key with jsonapi: true", () => {
    const pagy = new PagyClass({
      previous: 1,
      next: 3,
      count: 100,
      last: 5,
      options: { jsonapi: true },
    });
    const hash = pagy.urlsHash();

    expect(Object.keys(hash)).toEqual(["first", "prev", "next", "last"]);
    expect(hash.prev).toBe("https://example.com/1");
  });
});
