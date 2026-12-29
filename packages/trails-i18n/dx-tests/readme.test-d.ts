import { TrailsI18n } from "@blazetrails/trails-i18n";
import { describe, expectTypeOf, it } from "vitest";

describe("TrailsI18n", () => {
  it("takes a list of modules, and answers a set", () => {
    TrailsI18n.enabledModules = ["locale", "pluralization"];
    expectTypeOf(TrailsI18n.enabledModules).toEqualTypeOf<Set<string>>();
    // @ts-expect-error Ruby raises ArgumentError: value must be enumerable
    TrailsI18n.enabledModules = 1;
  });
});
