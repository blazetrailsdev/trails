import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../../lib/index.js";
import { useTestCase } from "../../../../helpers/models.js";

describe("Pagy::I18n::P11n::Polish Specs", () => {
  useTestCase();

  const rule = Pagy.I18n.P11n.Polish;

  it("returns :one for 1", () => {
    expect(rule.pluralFor(1)).toBe("one");
  });

  it("returns :few for 2-4 (excluding teens 12-14)", () => {
    for (const n of [2, 3, 4, 22, 23, 24, 32, 42, 102]) {
      expect(rule.pluralFor(n), `Failed for ${n}`).toBe("few");
    }
  });

  it("returns :many for 0, 5-9, teens, and others", () => {
    for (const n of [0, 5, 6, 7, 8, 9, 10, 11, 20, 21, 25]) {
      expect(rule.pluralFor(n), `Failed for ${n}`).toBe("many");
    }

    for (const n of [12, 13, 14, 112, 113, 114]) {
      expect(rule.pluralFor(n), `Failed for ${n}`).toBe("many");
    }
  });

  it("returns :other for fractionals", () => {
    expect(rule.pluralFor(1.5)).toBe("other");
  });
});
