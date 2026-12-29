import * as I18n from "@blazetrails/i18n";
import { describe, expect, it } from "vitest";
import { useTranslations } from "../../support/locales.js";
import { loadSchema } from "../../support/schema.js";
import "../../test-helper.js";
import { LocalizerTestModel } from "./localizer-test-model.js";

describe("localized state names", () => {
  loadSchema(LocalizerTestModel);
  useTranslations("en", "localizer-test-model-new-style");

  it("should localize", () => {
    const state = LocalizerTestModel.aasm().states.find((s) => s.equals("opened"))!;
    expect(state.localizedName).toBe("It's open now!");
    expect(state.humanName).toBe("It's open now!");
    expect(state.displayName).toBe("It's open now!");

    I18n.withLocale("fr", () => {
      expect(state.localizedName).toBe("C'est ouvert maintenant!");
      expect(state.humanName).toBe("C'est ouvert maintenant!");
      expect(state.displayName).toBe("C'est ouvert maintenant!");
    });
  });

  it("should use fallback", () => {
    const state = LocalizerTestModel.aasm().states.find((s) => s.equals("closed"))!;
    expect(state.localizedName).toBe("Closed");
    expect(state.humanName).toBe("Closed");
    expect(state.displayName).toBe("Closed");
  });
});
