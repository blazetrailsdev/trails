import { describe, expect, it } from "vitest";
import { Base } from "@blazetrails/activerecord";
import "../../test-helper.js";

describe("ActiveRecordModelExtensionTest", () => {
  it("An AR model responds to Kaminari defined methods", () => {
    expect(class extends Base {}).toRespondTo("page");
  });

  it("Kaminari doesn't prevent other AR extension gems to define a method", () => {
    expect(class extends Base {}).toRespondTo("fakeGemDefinedMethod");
  });
});
