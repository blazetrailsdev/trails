import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";

describe("Pagy::Helpers Loader Specs", () => {
  useTestCase();

  const loader = Pagy.HelperLoader as unknown as Record<string, { name: string }>;
  const numericLoader = Pagy.NumericHelperLoader as unknown as Record<string, { name: string }>;

  it("defines public methods for HelperLoader", () => {
    const publicMethods = ["pageUrl", "dataHash", "headersHash", "urlsHash", "nextTag"];
    for (const method of publicMethods) {
      expect(Object.keys(loader)).toContain(method);
    }
  });

  it("defines public methods for NumericHelperLoader", () => {
    const publicMethods = [
      "previousTag",
      "inputNavJs",
      "infoTag",
      "limitTagJs",
      "seriesNav",
      "seriesNavJs",
    ];
    for (const method of publicMethods) {
      expect(Object.keys(numericLoader)).toContain(method);
    }
  });

  it("defines protected methods for NumericHelperLoader", () => {
    const protectedMethods = [
      "bootstrapSeriesNav",
      "bootstrapSeriesNavJs",
      "bootstrapInputNavJs",
      "bulmaSeriesNav",
      "bulmaSeriesNavJs",
      "bulmaInputNavJs",
    ];
    for (const method of protectedMethods) {
      expect(Object.keys(numericLoader)).toContain(method);
    }
  });

  it("aliases methods to the loader", () => {
    let m = loader.pageUrl;
    expect(m.name).toBe("_pagyLoaderForPageUrl");

    m = numericLoader.bootstrapSeriesNav;
    expect(m.name).toBe("_pagyLoaderForBootstrapSeriesNav");
  });
});
