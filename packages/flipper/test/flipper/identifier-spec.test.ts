import { include, type Included } from "@blazetrails/ruby-compat/include";
import { Struct } from "@blazetrails/ruby-compat/struct";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../lib/flipper.js";

describe("Flipper::Identifier", () => {
  describe("#flipper_id", () => {
    it("uses class name and id", () => {
      class BlahBlah extends Struct.new("id") {
        declare id: unknown;
        declare flipperId: Included<typeof Flipper.Identifier>["flipperId"];
        static {
          include(this, Flipper.Identifier);
        }
      }
      expect(new BlahBlah(5).flipperId()).toEqual("BlahBlah;5");
    });
  });
});
