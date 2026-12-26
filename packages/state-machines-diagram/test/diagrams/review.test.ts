import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import "@blazetrails/state-machines-diagram";
import { Base } from "@blazetrails/state-machines-diagram/diagrams/base";

describe("ReviewTest", () => {
  it("malformed loads", () => {
    for (const input of [
      null,
      [],
      "x",
      new Map([[17, "x"]]),
      { type: "state_diagram", data: null },
      { type: "state_diagram", data: { states: null } },
      { type: "state_diagram", data: { states: ["idle"] } },
      { type: "state_diagram", data: { states: [new Map([[1, "idle"]])] } },
    ]) {
      expect(() => Base.fromH(input)).toThrow(TypeError);
    }
    expect(() => Base.fromH({ type: "state_diagram" })).toThrow(ArgumentError);
  });
});
