import { describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/actionview/test-case";
import { Assertion, assertRaise } from "@blazetrails/activesupport/testing/assertions";
import { testCase } from "../test-helper.js";

class RenderTemplateTest extends TestCase {
  declare render: (options: object) => Promise<string>;
}

describe("RenderTemplateTest", () => {
  const tc = testCase(RenderTemplateTest);

  it("supports specifying templates with a Regexp", async () => {
    await tc().render({ template: "test/hello-world" });
    tc().assertTemplate(/^test\/hello-world$/);
  });

  it("supports specifying partials", async () => {
    tc().controller.setControllerPath("test");
    await tc().render({ template: "test/calling-partial-with-layout" });
    tc().assertTemplate({ partial: "_partial-for-use-in-layout" });
  });

  it("supports specifying locals (passing)", async () => {
    tc().controller.setControllerPath("test");
    await tc().render({ template: "test/calling-partial-with-layout" });
    tc().assertTemplate({ partial: "_partial-for-use-in-layout", locals: { name: "David" } });
  });

  it("supports specifying locals (failing)", async () => {
    tc().controller.setControllerPath("test");
    await tc().render({ template: "test/calling-partial-with-layout" });
    const e = await assertRaise([Assertion], {}, () =>
      tc().assertTemplate({
        partial: "_partial-for-use-in-layout",
        locals: { name: "Somebody Else" },
      }),
    );
    expect(e.message).toMatch(/Somebody Else[^]*David/m);
  });

  it("supports different locals on the same partial", async () => {
    tc().controller.setControllerPath("test");
    await tc().render({ template: "test/render-two-partials" });
    tc().assertTemplate({ partial: "_partial", locals: { first: "1" } });
    tc().assertTemplate({ partial: "_partial", locals: { second: "2" } });
  });

  it("raises descriptive error message when template was not rendered", async () => {
    tc().controller.setControllerPath("test");
    await tc().render({ template: "test/hello-world-with-partial" });
    const e = await assertRaise([Assertion], {}, () =>
      tc().assertTemplate({ partial: "i-was-never-rendered", locals: { didNot: "happen" } }),
    );
    expect(e.message).toMatch("i-was-never-rendered to be rendered but it was not.");
    expect(e.message).toMatch('Expected ["/test/partial"] to include "i-was-never-rendered"');
  });

  it("specifying locals works when the partial is inside a directory with underline prefix", async () => {
    tc().controller.setControllerPath("test");
    await tc().render({ template: "test/render-partial-inside-directory" });
    tc().assertTemplate({
      partial: "test/_directory/_partial-with-locales",
      locals: { name: "Jane" },
    });
  });

  it("specifying locals works when the partial is inside a directory without underline prefix", async () => {
    tc().controller.setControllerPath("test");
    await tc().render({ template: "test/render-partial-inside-directory" });
    tc().assertTemplate({
      partial: "test/_directory/partial-with-locales",
      locals: { name: "Jane" },
    });
  });
});
