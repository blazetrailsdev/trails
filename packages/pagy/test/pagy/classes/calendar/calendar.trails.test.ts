import * as I18n from "@blazetrails/i18n";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import { local, useZone } from "../../../helpers/time.js";

describe("Pagy::Calendar.localize_with_rails_i18n_gem over the built package", () => {
  useZone("Etc/UTC");

  let originalLoadPath: ReturnType<typeof I18n.loadPath>;

  beforeEach(() => {
    originalLoadPath = [...I18n.loadPath()];
  });

  afterEach(async () => {
    await I18n.setLoadPath(originalLoadPath);
  });

  it("labels a calendar month in French", async () => {
    const month = new Pagy.Calendar.Month({ period: [local(2021, 2, 21), local(2021, 11, 13)] });
    expect(month.pageLabel(1)).toBe("Feb");

    await Pagy.Calendar.localizeWithTrailsI18nGem("fr");

    expect(I18n.withLocale("fr", () => month.pageLabel(1))).toBe("fév.");
  });
});
