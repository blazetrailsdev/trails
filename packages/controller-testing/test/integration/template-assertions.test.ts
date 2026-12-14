import { describe, expect, it } from "vitest";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { testCase } from "../test-helper.js";

class TemplateAssertionsIntegrationTest extends IntegrationTest {}

describe("TemplateAssertionsIntegrationTest", () => {
  const t = testCase(TemplateAssertionsIntegrationTest);

  it("template reset between requests", async () => {
    await t().get("/template-assertions/renderWithTemplate");
    t().assertTemplate("test/hello-world");

    await t().get("/template-assertions/renderNothing");
    t().assertTemplate(null);
  });

  it("partial reset between requests", async () => {
    await t().get("/template-assertions/renderWithPartial");
    t().assertTemplate({ partial: "test/_partial" });

    await t().get("/template-assertions/renderNothing");
    t().assertTemplate({ partial: null });
  });

  it("layout reset between requests", async () => {
    await t().get("/template-assertions/renderWithLayout");
    t().assertTemplate({ layout: "layouts/standard" });

    await t().get("/template-assertions/renderNothing");
    t().assertTemplate({ layout: null });
  });

  // PERMANENT-SKIP: `render file:` is a `RawFile`, which never instruments `!render_template` (vendor/rails/v8.1.4.1/actionview/lib/action_view/template/raw_file.rb:20-22).
  it.skip("file reset between requests", async () => {
    await t().get("/template-assertions/renderFileRelativePath");
    t().assertTemplate({ file: "README.rdoc" });

    await t().get("/template-assertions/renderNothing");
    t().assertTemplate({ file: null });
  });

  it("template reset between requests when opening a session", async () => {
    const session = t().openSession();
    await session.get("/template-assertions/renderWithTemplate");
    session.assertTemplate("test/hello-world");

    await session.get("/template-assertions/renderNothing");
    session.assertTemplate(null);
  });

  it("partial reset between requests when opening a session", async () => {
    const session = t().openSession();
    await session.get("/template-assertions/renderWithPartial");
    session.assertTemplate({ partial: "test/_partial" });

    await session.get("/template-assertions/renderNothing");
    session.assertTemplate({ partial: null });
  });

  it("layout reset between requests when opening a session", async () => {
    const session = t().openSession();
    await session.get("/template-assertions/renderWithLayout");
    session.assertTemplate({ layout: "layouts/standard" });

    await session.get("/template-assertions/renderNothing");
    session.assertTemplate({ layout: null });
  });

  // PERMANENT-SKIP: `render file:` is a `RawFile`, which never instruments `!render_template` (vendor/rails/v8.1.4.1/actionview/lib/action_view/template/raw_file.rb:20-22).
  it.skip("file reset between requests when opening a session", async () => {
    const session = t().openSession();
    await session.get("/template-assertions/renderFileRelativePath");
    session.assertTemplate({ file: "README.rdoc" });

    await session.get("/template-assertions/renderNothing");
    session.assertTemplate({ file: null });
  });

  it("assigns do not reset template assertion", async () => {
    await t().get("/template-assertions/renderWithLayout");
    expect(t().assigns("variableForLayout")).toEqual("hello");
    t().assertTemplate({ layout: "layouts/standard" });
  });

  it("cookies do not reset template assertion", async () => {
    await t().get("/template-assertions/renderWithLayout");
    void t().cookies;
    t().assertTemplate({ layout: "layouts/standard" });
  });
});
