import { Gem } from "@blazetrails/ruby-compat";
import { describe, expect, it } from "vitest";
import { JWT } from "../lib/jwt.js";
import { VERSION } from "../lib/version.js";

describe("JWT", () => {
  describe(".gem_version", () => {
    it("returns the gem version", () => {
      expect(
        (JWT.gemVersion as () => InstanceType<typeof Gem.Version>)().compare(
          new Gem.Version(VERSION.STRING),
        ),
      ).toBe(0);
    });
  });
  describe("VERSION constants", () => {
    it("has a MAJOR version", () => {
      expect(Number.isInteger(VERSION.MAJOR)).toBe(true);
    });

    it("has a MINOR version", () => {
      expect(Number.isInteger(VERSION.MINOR)).toBe(true);
    });

    it("has a TINY version", () => {
      expect(Number.isInteger(VERSION.TINY)).toBe(true);
    });

    it("has a PRE version", () => {
      expect(VERSION.PRE === null || typeof VERSION.PRE === "string").toBe(true);
    });

    it("has a STRING version", () => {
      expect(typeof VERSION.STRING).toBe("string");
    });
  });
});
