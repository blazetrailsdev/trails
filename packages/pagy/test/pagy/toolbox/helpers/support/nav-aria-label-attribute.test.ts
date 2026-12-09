import { describe, expect, it } from "vitest";

import { useTestCase } from "../../../../helpers/models.js";
import { StubPagy } from "../../../../helpers/stub.js";

describe("Pagy#nav_aria_label_attribute", () => {
  useTestCase();

  class PagyClass extends StubPagy {
    constructor({ last = 10 } = {}) {
      super({ last });
    }
  }

  it("generates default aria-label using I18n", () => {
    const pagy = new PagyClass({ last: 5 });
    expect(pagy.navAriaLabelAttribute()).toBe('aria-label="Pages"');
  });

  it("falls back to I18n default when aria_label is explicitly nil", () => {
    const pagy = new PagyClass({ last: 5 });
    expect(pagy.navAriaLabelAttribute({ ariaLabel: null })).toBe('aria-label="Pages"');
  });

  it("uses provided aria_label", () => {
    const pagy = new PagyClass();
    expect(pagy.navAriaLabelAttribute({ ariaLabel: "Custom Nav" })).toBe('aria-label="Custom Nav"');
  });
});
