import * as I18n from "@blazetrails/i18n";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import { local, useZone } from "../../../helpers/time.js";
import { trailsI18n } from "../../../helpers/trails-i18n.js";

vi.mock("node:module", async (importOriginal) => {
  const { stubTrailsI18n } = await import("../../../helpers/trails-i18n.js");
  return stubTrailsI18n(await importOriginal<typeof import("node:module")>());
});

describe("Pagy::Calendar.localize_with_rails_i18n_gem over the npm package", () => {
  useZone("Etc/UTC");

  let originalLoadPath: ReturnType<typeof I18n.loadPath>;

  beforeEach(() => {
    originalLoadPath = [...I18n.loadPath()];
  });

  afterEach(async () => {
    trailsI18n.resolve = undefined;
    await I18n.setLoadPath(originalLoadPath);
  });

  it("labels a calendar month in French", async () => {
    const month = new Pagy.Calendar.Month({ period: [local(2021, 2, 21), local(2021, 11, 13)] });
    expect(month.pageLabel(1)).toBe("Feb");

    await Pagy.Calendar.localizeWithTrailsI18nGem("fr");

    expect(I18n.withLocale("fr", () => month.pageLabel(1))).toBe("fév.");
  });

  it("names the npm package when it is not installed", async () => {
    trailsI18n.resolve = () => {
      throw new Error("Cannot find module '@blazetrails/trails-i18n/package.json'");
    };
    await expect(Pagy.Calendar.localizeWithTrailsI18nGem("fr")).rejects.toThrow(
      "Pagy: The package '@blazetrails/trails-i18n' must be installed if you don't use Trails",
    );
  });
});
