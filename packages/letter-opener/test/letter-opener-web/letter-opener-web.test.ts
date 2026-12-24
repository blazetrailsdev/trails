import "./trails-helper.js";
import { afterEach, describe, expect, it } from "vitest";
import { LetterOpenerWeb } from "@blazetrails/letter-opener/letter-opener-web";
import { Trails } from "@blazetrails/trailties";

describe("LetterOpenerWeb", () => {
  afterEach(() => LetterOpenerWeb.resetBang());

  describe(".config", () => {
    it("sets defaults", () => {
      const expected = Trails.root()!.join("tmp", "letter-opener");
      expect(LetterOpenerWeb.config().lettersLocation).toEqual(expected);
    });
  });

  describe(".configure", () => {
    it("yields config to the block", () => {
      LetterOpenerWeb.configure((config) => {
        expect(config).toBe(LetterOpenerWeb.config());
      });
    });

    it("retains settings set within the block", () => {
      LetterOpenerWeb.configure((config) => {
        config.lettersLocation = "tmp/test_path";
      });

      expect(LetterOpenerWeb.config().lettersLocation).toBe("tmp/test_path");
    });
  });

  describe(".reset!", () => {
    it("resets configuration", () => {
      LetterOpenerWeb.configure((config) => {
        config.lettersLocation = "tmp/test_path";
      });

      LetterOpenerWeb.resetBang();

      const expected = Trails.root()!.join("tmp", "letter-opener");
      expect(LetterOpenerWeb.config().lettersLocation).toEqual(expected);
    });
  });
});
