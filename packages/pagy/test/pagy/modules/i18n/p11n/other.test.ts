import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../../lib/index.js";
import { useTestCase } from "../../../../helpers/models.js";

describe("Pagy::I18n::P11n::Other Specs", () => {
  useTestCase();

  const rule = Pagy.I18n.P11n.Other;

  it("always returns :other", () => {
    for (const n of [0, 1, 2, 5, 10, 100, -1, 1.5]) {
      expect(rule.pluralFor(n)).toBe("other");
    }
  });
});
