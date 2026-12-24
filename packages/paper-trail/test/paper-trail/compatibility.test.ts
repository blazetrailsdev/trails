import { describe, expect, it } from "vitest";
import "../spec-helper.js";
import { PaperTrail } from "@blazetrails/paper-trail";
import { Gem } from "@blazetrails/ruby-compat/gem";

describe("Compatibility", () => {
  describe(".check_activerecord", () => {
    describe("when compatible", () => {
      it("does not produce output", async () => {
        const arVersion = new Gem.Version("7.1.0");
        await expect(() => PaperTrail.Compatibility.checkActiverecord(arVersion)).not.toOutput(
          undefined,
          "stderr",
        );
      });
    });

    describe("when incompatible", () => {
      it("writes a warning to stderr", async () => {
        const arVersion = new Gem.Version("8.2.0");
        await expect(() => PaperTrail.Compatibility.checkActiverecord(arVersion)).toOutput(
          /not compatible/,
          "stderr",
        );
      });
    });
  });
});
