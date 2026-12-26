import { describe, expect, it } from "vitest";
import { JSON } from "@blazetrails/ruby-compat/json";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { Base } from "@blazetrails/state-machines-diagram/diagrams/base";

describe("BaseTest", () => {
  it("base is abstract", () => {
    expect(() => new Base()).toThrow(NotImplementedError);
  });

  it("from json rejects invalid json", () => {
    expect(() => Base.fromJson("{")).toThrow(JSON.ParserError);
  });
});
