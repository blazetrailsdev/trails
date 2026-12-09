import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../../lib/index.js";
import { useTestCase } from "../../../../helpers/models.js";

describe("Pagy::I18n::P11n::OneOther Specs", () => {
  useTestCase();

  const rule = Pagy.I18n.P11n.OneOther;

  it("returns :one for 1", () => {
    expect(rule.pluralFor(1)).toBe("one");
  });

  it("returns :other for 0", () => {
    expect(rule.pluralFor(0)).toBe("other");
  });

  it("returns :other for other numbers", () => {
    expect(rule.pluralFor(2)).toBe("other");
    expect(rule.pluralFor(10)).toBe("other");
    expect(rule.pluralFor(100)).toBe("other");
  });
});
