import { describe, expect, it, onTestFinished, vi } from "vitest";
import { TestCase } from "@blazetrails/actionpack/testing";
import { Assertion } from "@blazetrails/activesupport/testing/assertions";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { stderr } from "@blazetrails/ruby-compat/process-adapter";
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

  it("with nil fails when template rendered", async () => {
    await tc().get("renderWithTemplate");

    expect(() => tc().assertTemplate(null)).toThrow(Assertion);
  });

  it("fails with incorrect string that matches", async () => {
    await tc().get("renderWithTemplate");

    expect(() => tc().assertTemplate("est/he")).toThrow(Assertion);
  });

  it("fails with wrong layout", async () => {
    await tc().get("renderWithLayout");

    expect(() => tc().assertTemplate({ layout: "application" })).toThrow(Assertion);
  });

  it("fails expecting no layout", async () => {
    await tc().get("renderWithLayout");

    expect(() => tc().assertTemplate({ layout: null })).toThrow(Assertion);
  });

  it("fails expecting not known layout", async () => {
    await tc().get("renderWithLayout");

    expect(() => tc().assertTemplate({ layout: 1 as never })).toThrow(ArgumentError);
  });

  it("locals option to assert template is not supported", async () => {
    await tc().get("renderNothing");

    let warningBuffer = "";
    const write = vi.spyOn(stderr, "write").mockImplementation((string) => {
      warningBuffer += String(string);
      return true;
    });
    onTestFinished(() => write.mockRestore());

    tc().assertTemplate({ partial: "customer_greeting", locals: { greeting: "Bonjour" } });
    expect(warningBuffer).toContain(
      "the :locals option to #assert_template is only supported in a ActionView::TestCase\n",
    );
  });
});
