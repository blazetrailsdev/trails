import { PaperTrail } from "@blazetrails/paper-trail";
import { describe, expectTypeOf, it } from "vitest";

describe("PaperTrail", () => {
  it("is turned on and off", () => {
    expectTypeOf(PaperTrail.isEnabled()).toEqualTypeOf<boolean>();
    PaperTrail.enabled = false;
    PaperTrail.request().whodunnit = "import job";
  });

  it("answers what its block does", () => {
    PaperTrail.request({ whodunnit: "importer", enabled: true }, async () => {});
    // @ts-expect-error Ruby raises PaperTrail::Request::InvalidOption: Invalid option: who
    PaperTrail.request({ who: "importer" }, async () => {});
  });
});
