import { beforeEach, describe, expect, it } from "vitest";

import { useTestCase } from "../../../helpers/models.js";
import { StubPagy } from "../../../helpers/stub.js";

describe("Pagy#page_url", () => {
  useTestCase();

  class PagyClass extends StubPagy {
    override composePageUrl(page: unknown): string {
      return `https://example.com/foo?page=${String(page || 1)}`;
    }
  }

  let pagy: PagyClass;
  beforeEach(() => {
    pagy = new PagyClass({ page: 3, previous: 2, next: 4, last: 10 });
  });

  it("returns url for :first", () => {
    expect(pagy.pageUrl("first")).toBe("https://example.com/foo?page=1");
  });

  it("returns url for :previous", () => {
    expect(pagy.pageUrl("previous")).toBe("https://example.com/foo?page=2");
  });

  it("returns nil for :previous if previous is nil", () => {
    pagy.previous = null;
    expect(pagy.pageUrl("previous")).toBeNull();
  });

  it("returns url for :current", () => {
    expect(pagy.pageUrl("current")).toBe("https://example.com/foo?page=3");
  });

  it("returns url for :next", () => {
    expect(pagy.pageUrl("next")).toBe("https://example.com/foo?page=4");
  });

  it("returns nil for :next if next is nil", () => {
    pagy.next = null;
    expect(pagy.pageUrl("next")).toBeNull();
  });

  it("returns url for :last", () => {
    expect(pagy.pageUrl("last")).toBe("https://example.com/foo?page=10");
  });

  it("returns nil for :last if last is nil", () => {
    pagy.last = null;
    expect(pagy.pageUrl("last")).toBeNull();
  });

  it("returns url for specific page number", () => {
    expect(pagy.pageUrl(5)).toBe("https://example.com/foo?page=5");
  });
});
