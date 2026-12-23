import { describe, expect, it } from "vitest";
import { Mash } from "@blazetrails/hashie/mash.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include } from "@blazetrails/ruby-compat/include";
import { SnakyHash } from "../../lib/snaky-hash/snaky-hash.js";

describe("SnakyHash::Snake", () => {
  const badSnake = () => {
    const klass = class extends Mash {};
    include(klass, new SnakyHash.Snake({ keyType: "slartibartfarst" }));
  };

  it("raises an error", () => {
    expect(badSnake).toThrow(ArgumentError);
  });
});
