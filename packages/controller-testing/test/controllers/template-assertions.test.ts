import { describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/actionpack/testing";
import { Assertion } from "@blazetrails/activesupport/testing/assertions";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { testCase } from "../test-helper.js";
import { TemplateAssertionsController } from "../dummy/app/controllers/template-assertions-controller.js";

class TemplateAssertionsControllerTest extends TestCase {
  static {
    this.tests(TemplateAssertionsController);
  }
}

describe("TemplateAssertionsControllerTest", () => {
  const tc = testCase(TemplateAssertionsControllerTest);

  it("with invalid hash keys raises argument error", async () => {
    expect(() => tc().assertTemplate({ foo: "bar" } as never)).toThrow(ArgumentError);
  });

  it("fails with incorrect string that matches", async () => {
    await tc().get("renderWithTemplate");

    expect(() => tc().assertTemplate("est/he")).toThrow(Assertion);
  });

  it("passes with correct symbol", async () => {
    await tc().get("renderWithTemplate");
    tc().assertTemplate(":hello-world");
  });

  it("passes with correct layout symbol", async () => {
    await tc().get("renderWithLayout");
    tc().assertTemplate({ layout: ":standard" });
  });

  it("fails expecting not known layout", async () => {
    await tc().get("renderWithLayout");

    expect(() => tc().assertTemplate({ layout: 1 as never })).toThrow(ArgumentError);
  });
});
