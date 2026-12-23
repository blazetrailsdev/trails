import { afterEach, describe, expect, it } from "vitest";
import { AUTH_SANITIZER as Sanitizer } from "../../lib/auth-sanitizer.js";

describe("Auth::Sanitizer", () => {
  it("has a version number", () => {
    expect(Sanitizer.VERSION).not.toBeNull();
  });

  describe(".filtered_label", () => {
    it("returns the default label when no provider is installed", () => {
      expect(Sanitizer.filteredLabel()).toBe("[FILTERED]");
    });
  });

  describe(".filtered_label_provider=", () => {
    afterEach(() => {
      Sanitizer.filteredLabelProvider = Sanitizer.DEFAULT_FILTERED_LABEL_PROVIDER;
    });

    it("allows replacing the label with a custom provider", () => {
      Sanitizer.filteredLabelProvider = () => "[REDACTED]";
      expect(Sanitizer.filteredLabel()).toBe("[REDACTED]");
    });
  });

  describe(".default_filtered_keys", () => {
    it("returns an array of default key names", () => {
      expect(Sanitizer.defaultFilteredKeys()).toEqual(
        expect.arrayContaining(["access_token", "client_secret", "token"]),
      );
    });
  });

  describe("isolated loading", () => {
    // PERMANENT-SKIP: AuthSanitizer::Loader evaluates an isolated copy of the constant tree; an ES module is already isolated (RFC 0413 § 1).
    it.skip("loads Auth::Sanitizer without defining a top-level Auth constant", () => {});

    // PERMANENT-SKIP: AuthSanitizer::Loader evaluates an isolated copy of the constant tree; an ES module is already isolated (RFC 0413 § 1).
    it.skip("supports anonymous loader evaluation without defining top-level namespaces", () => {});
  });

  describe(".sanitize", () => {
    it("recursively redacts configured keys in hashes and arrays", () => {
      const input = {
        client_secret: "private",
        grant_type: "refresh_token",
        nested: [{ access_token: "also-private", keep: "visible" }],
      };

      const result = Sanitizer.sanitize(input);

      expect(result).toEqual({
        client_secret: "[FILTERED]",
        grant_type: "refresh_token",
        nested: [{ access_token: "[FILTERED]", keep: "visible" }],
      });
      expect(input.client_secret).toBe("private");
    });

    it("uses caller-provided keys and label", () => {
      const result = Sanitizer.sanitize(
        { my_secret: "private" },
        { filteredKeys: ["my_secret"], label: "[HIDDEN]" },
      );

      expect(result).toEqual({ my_secret: "[HIDDEN]" });
    });

    it("sanitizes string values using logger-supported formats", () => {
      const result = Sanitizer.sanitize(
        '{"client_secret" => "private", access_token=another-secret}',
      );

      expect(result).toContain('"client_secret" => "[FILTERED]"');
      expect(result).toContain("access_token=[FILTERED]");
      expect(result).not.toMatch(/private|another-secret/);
    });

    it("returns other scalar values unchanged", () => {
      expect(Sanitizer.sanitize(42)).toBe(42);
    });
  });
});
