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

  it("with partial", async () => {
    await tc().get("renderWithPartial");
    tc().assertTemplate({ partial: "_partial" });
  });

  // PERMANENT-SKIP: `render file:` is a `RawFile`, which never instruments `!render_template` (vendor/rails/v8.1.4.1/actionview/lib/action_view/template/raw_file.rb:20-22).
  it.skip("file with relative path success", async () => {
    await tc().get("renderFileRelativePath");
    tc().assertTemplate({ file: "README.rdoc" });
  });

  it("with file failure", async () => {
    await tc().get("renderFileAbsolutePath");

    expect(() => tc().assertTemplate({ file: "test/hello-world" })).toThrow(Assertion);
  });

  it("with nil passes when no template rendered", async () => {
    await tc().get("renderNothing");
    tc().assertTemplate(null);
  });

  it("with nil fails when template rendered", async () => {
    await tc().get("renderWithTemplate");

    expect(() => tc().assertTemplate(null)).toThrow(Assertion);
  });

  it("with empty string fails when template rendered", async () => {
    await tc().get("renderWithTemplate");

    expect(() => tc().assertTemplate("")).toThrow(Assertion);
  });

  it("with empty string fails when no template rendered", async () => {
    await tc().get("renderNothing");

    expect(() => tc().assertTemplate("")).toThrow(Assertion);
  });

  it("passes with correct string", async () => {
    await tc().get("renderWithTemplate");
    tc().assertTemplate("hello-world");
    tc().assertTemplate("test/hello-world");
  });

  it("passes with correct symbol", async () => {
    await tc().get("renderWithTemplate");
    tc().assertTemplate(":hello-world");
  });

  it("fails with incorrect string", async () => {
    await tc().get("renderWithTemplate");

    expect(() => tc().assertTemplate("hello-planet")).toThrow(Assertion);
  });

  it("fails with incorrect string that matches", async () => {
    await tc().get("renderWithTemplate");

    expect(() => tc().assertTemplate("est/he")).toThrow(Assertion);
  });

  it("fails with repeated name in path", async () => {
    await tc().get("renderWithTemplateRepeatingInPath");

    expect(() => tc().assertTemplate("test/hello")).toThrow(Assertion);
  });

  it("fails with incorrect symbol", async () => {
    await tc().get("renderWithTemplate");

    expect(() => tc().assertTemplate(":hello-planet")).toThrow(Assertion);
  });

  it("fails with incorrect symbol that matches", async () => {
    await tc().get("renderWithTemplate");

    expect(() => tc().assertTemplate(":est/he")).toThrow(Assertion);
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

  it("passes with correct layout", async () => {
    await tc().get("renderWithLayout");
    tc().assertTemplate({ layout: "layouts/standard" });
  });

  it("passes with layout and partial", async () => {
    await tc().get("renderWithLayoutAndPartial");
    tc().assertTemplate({ layout: "layouts/standard" });
    tc().assertTemplate({ partial: "test/_partial" });
  });

  it("passed with no layout", async () => {
    await tc().get("renderWithTemplate");
    tc().assertTemplate({ layout: null });
  });

  it("passed with no layout false", async () => {
    await tc().get("renderWithTemplate");
    tc().assertTemplate({ layout: false });
  });

  it("passes with correct layout without layouts prefix", async () => {
    await tc().get("renderWithLayout");
    tc().assertTemplate({ layout: "standard" });
  });

  it("passes with correct layout symbol", async () => {
    await tc().get("renderWithLayout");
    tc().assertTemplate({ layout: ":standard" });
  });

  it("assert template reset between requests", async () => {
    await tc().get("renderWithTemplate");
    tc().assertTemplate("test/hello-world");

    await tc().get("renderNothing");
    tc().assertTemplate(null);

    await tc().get("renderWithPartial");
    tc().assertTemplate({ partial: "test/_partial" });

    await tc().get("renderNothing");
    tc().assertTemplate({ partial: null });

    await tc().get("renderWithLayout");
    tc().assertTemplate({ layout: "layouts/standard" });

    await tc().get("renderNothing");
    tc().assertTemplate({ layout: null });

    await tc().get("renderNothing");
    tc().assertTemplate({ file: null });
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
