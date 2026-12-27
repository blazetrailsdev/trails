import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import { Developer } from "../lib/strategies/developer.js";
import "./helper.js";

describe("OmniAuth::Strategies::Developer (trails)", () => {
  it("takes a trailing function as the block, and a trailing class as an argument", () => {
    const strategy = new Developer(null, (options: { uidField: string }) => {
      options.uidField = "name";
    });
    expect(strategy.options.uidField).toBe("name");
    expect(() => new Developer(null, class {})).toThrow(ArgumentError);
  });
});
