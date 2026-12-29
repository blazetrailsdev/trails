import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Input, Raabro } from "../lib/raabro.js";

describe("Raabro.seq with a Symbol quantifier first", () => {
  it("names the quantifier without its colon", () => {
    expect(() => Raabro.seq(null, new Input("tato"), ":qmark")).toThrow(
      new ArgumentError("lone quantifier qmark"),
    );
  });
});
