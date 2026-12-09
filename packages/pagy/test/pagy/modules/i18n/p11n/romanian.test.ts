import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../../lib/index.js";
import { useTestCase } from "../../../../helpers/models.js";

describe("Pagy::I18n::P11n::Romanian Specs", () => {
  useTestCase();

  const rule = Pagy.I18n.P11n.Romanian;

  it("returns :one for 1", () => {
    expect(rule.pluralFor(1)).toBe("one");
  });

  it("returns :few for 0 and n % 100 in 1..19 (except 1)", () => {
    for (const n of [0, 2, 5, 19, 101, 102, 119, 1001]) {
      expect(rule.pluralFor(n), `Failed for ${n}`).toBe("few");
    }
  });

  it("returns :other for everything else", () => {
    for (const n of [20, 21, 99, 100, 120, 200, 1000]) {
      expect(rule.pluralFor(n), `Failed for ${n}`).toBe("other");
    }
  });
});
