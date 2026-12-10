import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../../lib/index.js";
import { useTestCase } from "../../../../helpers/models.js";

describe("Pagy::I18n::P11n::WestSlavic Specs", () => {
  useTestCase();

  const rule = Pagy.I18n.P11n.WestSlavic;

  it("returns :one for 1", () => {
    expect(rule.pluralFor(1)).toBe("one");
  });

  it("returns :few for 2, 3, 4", () => {
    for (const n of [2, 3, 4]) {
      expect(rule.pluralFor(n), `Failed for ${n}`).toBe("few");
    }
  });

  it("returns :other for everything else", () => {
    for (const n of [0, 5, 10, 22, 100]) {
      expect(rule.pluralFor(n), `Failed for ${n}`).toBe("other");
    }
  });
});
