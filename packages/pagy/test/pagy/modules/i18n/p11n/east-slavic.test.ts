import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../../lib/index.js";
import { useTestCase } from "../../../../helpers/models.js";

describe("Pagy::I18n::P11n::EastSlavic Specs", () => {
  useTestCase();

  const rule = Pagy.I18n.P11n.EastSlavic;

  it("returns :one for numbers ending in 1 (except 11)", () => {
    for (const n of [1, 21, 31, 41, 101, 1001]) {
      expect(rule.pluralFor(n), `Failed for ${n}`).toBe("one");
    }
  });

  it("returns :few for numbers ending in 2-4 (except 12-14)", () => {
    for (const n of [2, 3, 4, 22, 23, 24, 32, 102]) {
      expect(rule.pluralFor(n), `Failed for ${n}`).toBe("few");
    }
  });

  it("returns :many for 0, 5-9, and teens (11-14)", () => {
    for (const n of [0, 5, 6, 7, 8, 9, 10]) {
      expect(rule.pluralFor(n), `Failed for ${n}`).toBe("many");
    }

    for (const n of [11, 12, 13, 14, 15, 19, 111, 112]) {
      expect(rule.pluralFor(n), `Failed for ${n}`).toBe("many");
    }

    for (const n of [20, 25, 29, 100, 105]) {
      expect(rule.pluralFor(n), `Failed for ${n}`).toBe("many");
    }
  });

  it("returns :other for fractional numbers", () => {
    expect(rule.pluralFor(1.5)).toBe("other");
  });
});
