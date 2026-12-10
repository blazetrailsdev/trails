import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../../lib/index.js";
import { useTestCase } from "../../../../helpers/models.js";

describe("Pagy::I18n::P11n::Arabic Specs", () => {
  useTestCase();

  const rule = Pagy.I18n.P11n.Arabic;

  it("returns :zero for 0", () => {
    expect(rule.pluralFor(0)).toBe("zero");
  });

  it("returns :one for 1", () => {
    expect(rule.pluralFor(1)).toBe("one");
  });

  it("returns :two for 2", () => {
    expect(rule.pluralFor(2)).toBe("two");
  });

  it("returns :few for 3-10 and 103-110", () => {
    for (const n of [3, 5, 10, 103, 105, 110, 203]) {
      expect(rule.pluralFor(n), `Failed for ${n}`).toBe("few");
    }
  });

  it("returns :many for 11-99 and 111-199", () => {
    for (const n of [11, 20, 99, 111, 150, 199, 211]) {
      expect(rule.pluralFor(n), `Failed for ${n}`).toBe("many");
    }
  });

  it("returns :other for 100, 101, 102, 200...", () => {
    for (const n of [100, 101, 102, 200, 201, 202, 1000]) {
      expect(rule.pluralFor(n), `Failed for ${n}`).toBe("other");
    }
  });
});
