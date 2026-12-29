import { TemplateAssertions, Testing, TestProcess } from "@blazetrails/controller-testing";
import { describe, expectTypeOf, it } from "vitest";

describe("Testing", () => {
  it("installs its helpers", () => {
    expectTypeOf(Testing.install()).toEqualTypeOf<void>();
    expectTypeOf(TestProcess.assigns).not.toBeAny();
    expectTypeOf(TemplateAssertions.assertTemplate).not.toBeAny();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'uninstall'
    Testing.uninstall();
  });
});
