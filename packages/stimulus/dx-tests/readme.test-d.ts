import { Stimulus, VERSION } from "@blazetrails/stimulus";
import { describe, expectTypeOf, it } from "vitest";

describe("Stimulus", () => {
  it("has a version, and its engine", () => {
    expectTypeOf<typeof VERSION>().toExtend<string>();
    expectTypeOf(Stimulus.VERSION).toEqualTypeOf<string>();
    // @ts-expect-error Ruby raises NameError: uninitialized constant Stimulus::Nope
    void Stimulus.Nope;
  });
});
