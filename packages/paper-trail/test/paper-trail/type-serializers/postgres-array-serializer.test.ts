import { beforeEach, describe, expect, it, vi } from "vitest";
import "../../spec-helper.js";
import { kernelRand } from "@blazetrails/ruby-compat/kernel-rand";
import { PostgresArraySerializer } from "../../../lib/type-serializers/postgres-array-serializer.js";
import { FFaker } from "../../support/ffaker.js";

describe("PostgresArraySerializer", () => {
  let wordArray: string[];
  let theThing: PostgresArraySerializer;

  beforeEach(() => {
    wordArray = Array.from({ length: 4 + Number(kernelRand(5)) }, () => FFaker.Lorem.word());
    theThing = new PostgresArraySerializer("foo" as never, "bar");
  });

  describe(".deserialize", () => {
    it("deserializes array to Ruby", () => {
      expect(theThing.deserialize(wordArray)).toEqual(wordArray);
    });

    it("deserializes string to Ruby array", () => {
      const wordArrayAsString = wordArray.join("|");
      const deserializeWithAr = vi
        .spyOn(
          theThing as unknown as { deserializeWithAr(array: string): unknown },
          "deserializeWithAr",
        )
        .mockReturnValue(wordArray);
      expect(theThing.deserialize(wordArrayAsString)).toEqual(wordArray);
      expect(deserializeWithAr).toHaveBeenCalled();
    });
  });

  describe(".dump", () => {
    it("serializes Ruby to JSON", () => {
      expect(theThing.serialize(wordArray)).toEqual(wordArray);
    });
  });
});
