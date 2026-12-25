import { beforeEach, describe, expect, it } from "vitest";
import { Flipper } from "../../lib/flipper.js";

const { SyncVersion } = Flipper;

describe("Flipper::SyncVersion", () => {
  describe(".from_header", () => {
    it("builds a version from an integer string", () => {
      expect(SyncVersion.fromHeader("abc", "42")).toEqualRuby(new SyncVersion("abc", 42));
    });

    it("returns nil for missing or malformed values", () => {
      for (const value of [null, "", "nope", "4.2", "0x10"]) {
        expect(SyncVersion.fromHeader("abc", value)).toBeNull();
      }
    });
  });

  describe(".parse", () => {
    it("round trips #to_s", () => {
      const version = new SyncVersion("abc", 42);
      expect(SyncVersion.parse(version.toString())).toEqualRuby(version);
    });

    it("returns nil for missing or malformed values", () => {
      for (const value of [null, "", "42", ":42", "abc:", "abc:nope"]) {
        expect(SyncVersion.parse(value)).toBeNull();
      }
    });
  });

  describe("#older_than?", () => {
    let version: InstanceType<typeof SyncVersion>;
    beforeEach(() => {
      version = new SyncVersion("abc", 10);
    });

    it("compares numbers within a scope", () => {
      expect(version.isOlderThan(new SyncVersion("abc", 11))).toBe(true);
      expect(version.isOlderThan(new SyncVersion("abc", 10))).toBe(false);
      expect(version.isOlderThan(new SyncVersion("abc", 9))).toBe(false);
    });

    it("is never older than a version from another scope", () => {
      expect(version.isOlderThan(new SyncVersion("xyz", 100))).toBe(false);
    });

    it("is not older than nil", () => {
      expect(version.isOlderThan(null)).toBe(false);
    });
  });
});
