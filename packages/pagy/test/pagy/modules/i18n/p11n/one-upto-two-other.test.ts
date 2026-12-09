import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../../lib/index.js";
import { useTestCase } from "../../../../helpers/models.js";

describe("Pagy::I18n::P11n::OneUptoTwoOther Specs", () => {
  useTestCase();

  const rule = Pagy.I18n.P11n.OneUptoTwoOther;

  it("returns :one for [0, 2)", () => {
    for (const n of [0, 0.5, 1, 1.99]) {
      expect(rule.pluralFor(n), `Failed for ${n}`).toBe("one");
    }
  });

  it("returns :other for 2 and above", () => {
    for (const n of [2, 2.1, 3, 10, 100]) {
      expect(rule.pluralFor(n), `Failed for ${n}`).toBe("other");
    }
  });

  it("returns :other for negative numbers", () => {
    expect(rule.pluralFor(-1)).toBe("other");
  });
});
