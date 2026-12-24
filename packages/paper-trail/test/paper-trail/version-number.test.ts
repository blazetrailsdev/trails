import { describe, expect, it } from "vitest";
import "../spec-helper.js";
import { PaperTrail } from "@blazetrails/paper-trail";

const { VERSION } = PaperTrail;

describe("VERSION", () => {
  describe("STRING", () => {
    it("joins the numbers into a period separated string", () => {
      expect(VERSION.STRING).toBe(
        [VERSION.MAJOR, VERSION.MINOR, VERSION.TINY, VERSION.PRE]
          .filter((x) => x != null)
          .join("."),
      );
    });
  });
});
