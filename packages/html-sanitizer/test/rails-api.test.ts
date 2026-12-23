import "./test-helper.js";
import { describe, expect, test, vi } from "vitest";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { HTML, HTML4, Html } from "../lib/index.js";
import { HTML5 } from "../lib/index.js";

describe("RailsApiTest", () => {
  test("html module name alias", () => {
    expect(Html).toBe(HTML);
    expect(rbModName(Html)).toBe("Trails::HTML");
    expect(rbModName(HTML)).toBe("Trails::HTML");
  });

  test("html scrubber class names", () => {
    expect(Html.PermitScrubber).toBeTruthy();
    expect(Html.TargetScrubber).toBeTruthy();
    expect(Html.TextOnlyScrubber).toBeTruthy();
    expect(Html.Sanitizer).toBeTruthy();
  });

  test("best supported vendor when html5 is not supported returns html4", () => {
    const stub = vi.spyOn(HTML.Sanitizer, "isHtml5Support").mockReturnValue(false);
    try {
      expect(HTML.Sanitizer.bestSupportedVendor()).toBe(HTML4.Sanitizer);
    } finally {
      stub.mockRestore();
    }
  });

  test.skipIf(!HTML.Sanitizer.isHtml5Support())(
    "best supported vendor when html5 is supported returns html5",
    () => {
      const stub = vi.spyOn(HTML.Sanitizer, "isHtml5Support").mockReturnValue(true);
      try {
        expect(HTML.Sanitizer.bestSupportedVendor()).toBe(HTML5.Sanitizer);
      } finally {
        stub.mockRestore();
      }
    },
  );

  test("html4 sanitizer alias full", () => {
    expect(HTML.FullSanitizer).toBe(HTML4.FullSanitizer);
    expect(rbModName(HTML.FullSanitizer)).toBe("Trails::HTML4::FullSanitizer");
  });

  test("html4 sanitizer alias link", () => {
    expect(HTML.LinkSanitizer).toBe(HTML4.LinkSanitizer);
    expect(rbModName(HTML.LinkSanitizer)).toBe("Trails::HTML4::LinkSanitizer");
  });

  test("html4 sanitizer alias safe list", () => {
    expect(HTML.SafeListSanitizer).toBe(HTML4.SafeListSanitizer);
    expect(rbModName(HTML.SafeListSanitizer)).toBe("Trails::HTML4::SafeListSanitizer");
  });

  test("html4 full sanitizer", () => {
    expect(HTML.Sanitizer.fullSanitizer).toBe(HTML4.FullSanitizer);
    expect(HTML4.Sanitizer.fullSanitizer).toBe(HTML4.FullSanitizer);
  });

  test("html4 link sanitizer", () => {
    expect(HTML.Sanitizer.linkSanitizer).toBe(HTML4.LinkSanitizer);
    expect(HTML4.Sanitizer.linkSanitizer).toBe(HTML4.LinkSanitizer);
  });

  test("html4 safe list sanitizer", () => {
    expect(HTML.Sanitizer.safeListSanitizer).toBe(HTML4.SafeListSanitizer);
    expect(HTML4.Sanitizer.safeListSanitizer).toBe(HTML4.SafeListSanitizer);
  });

  test("html4 white list sanitizer", () => {
    expect(HTML.Sanitizer.whiteListSanitizer).toBe(HTML4.SafeListSanitizer);
    expect(HTML4.Sanitizer.whiteListSanitizer).toBe(HTML4.SafeListSanitizer);
  });

  test.skipIf(!HTML.Sanitizer.isHtml5Support())("html5 full sanitizer", () => {
    expect(HTML5.Sanitizer.fullSanitizer).toBe(HTML5.FullSanitizer);
  });

  test.skipIf(!HTML.Sanitizer.isHtml5Support())("html5 link sanitizer", () => {
    expect(HTML5.Sanitizer.linkSanitizer).toBe(HTML5.LinkSanitizer);
  });

  test.skipIf(!HTML.Sanitizer.isHtml5Support())("html5 safe list sanitizer", () => {
    expect(HTML5.Sanitizer.safeListSanitizer).toBe(HTML5.SafeListSanitizer);
  });

  test.skipIf(!HTML.Sanitizer.isHtml5Support())("html5 white list sanitizer", () => {
    expect(HTML5.Sanitizer.whiteListSanitizer).toBe(HTML5.SafeListSanitizer);
  });

  test("allowed uri returns true for allowed protocols", () => {
    expect(HTML.Sanitizer.isAllowedUri("https://example.com")).toBeTruthy();
    expect(HTML.Sanitizer.isAllowedUri("http://example.com")).toBeTruthy();
    expect(HTML.Sanitizer.isAllowedUri("mailto:user@example.com")).toBeTruthy();
  });

  test("allowed uri returns false for disallowed protocols", () => {
    expect(HTML.Sanitizer.isAllowedUri("javascript:alert(1)")).toBeFalsy();
  });

  test("allowed uri returns true for relative uris", () => {
    expect(HTML.Sanitizer.isAllowedUri("/relative/path")).toBeTruthy();
  });
});
