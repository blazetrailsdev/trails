import { describe, expect, it } from "vitest";
import { Util } from "../../../lib/ui/util.js";

describe("Flipper::UI::Util", () => {
  describe("#blank?", () => {
    describe("with a string", () => {
      it("returns true if blank", () => {
        expect(Util.isBlank(null)).toBe(true);
        expect(Util.isBlank("")).toBe(true);
        expect(Util.isBlank("   ")).toBe(true);
      });

      it("returns false if not blank", () => {
        expect(Util.isBlank("nope")).toBe(false);
      });
    });
  });

  describe("#normalize_feature_name", () => {
    it("keeps accented and non-latin characters", () => {
      expect(Util.normalizeFeatureName("caf\u00E9")).toEqual("caf\u00E9");
      expect(Util.normalizeFeatureName("\u65B0\u6A5F\u80FD")).toEqual("\u65B0\u6A5F\u80FD");
    });

    it("removes invisible characters like zero width spaces, joiners, bom and soft hyphens", () => {
      expect(Util.normalizeFeatureName("f\u200Bea\u2060ture")).toEqual("feature");
      expect(Util.normalizeFeatureName("\uFEFFfeat\u00ADure")).toEqual("feature");
    });

    it("trims unicode whitespace like non-breaking and ideographic spaces", () => {
      expect(Util.normalizeFeatureName("\u00A0feature\u3000")).toEqual("feature");
    });

    it("strips surrounding whitespace", () => {
      expect(Util.normalizeFeatureName("  notifications_next  ")).toEqual("notifications_next");
    });

    it("returns empty string for nil", () => {
      expect(Util.normalizeFeatureName(null)).toEqual("");
    });
  });
});
