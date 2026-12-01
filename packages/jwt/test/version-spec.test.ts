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
      expect(VERSION.MAJOR).toBeTypeOf("number");
    });

    it("has a MINOR version", () => {
      expect(VERSION.MINOR).toBeTypeOf("number");
    });

    it("has a TINY version", () => {
      expect(VERSION.TINY).toBeTypeOf("number");
    });

    it("has a PRE version", () => {
      expect(VERSION.PRE ?? "").toBeTypeOf("string");
    });

    it("has a STRING version", () => {
      expect(VERSION.STRING).toBeTypeOf("string");
    });
  });
});
