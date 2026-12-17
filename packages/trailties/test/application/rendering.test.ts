import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Methods } from "@blazetrails/rack-test";
import * as Nokogiri from "@blazetrails/nokogiri";
import { include } from "@blazetrails/ruby-compat/include";
import { rbInspect, TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import type { Generation, Rack } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

type Host = Generation &
  Omit<Rack, "get"> & {
    get(path: string, params?: unknown, env?: Record<string, unknown>): Promise<unknown>;
    lastResponse(): { status: number; body: string };
  };

class RenderingTest extends TestCase {}
include(RenderingTest, Isolation);
include(RenderingTest, Methods);
registerSpecType(/^RenderingTest$/, RenderingTest);

const ROOT_TO_PAGES = `
  import { Trails } from "@blazetrails/trailties";
  Trails.application!.routes().draw(function () {
    this.root({ to: "pages#show" });
  });
`;

describe("RenderingTest", { timeout: 120_000 }, () => {
  let t: Host;

  beforeEach(async () => {
    t = new RenderingTest("test") as unknown as Host;
    await t.buildApp();
  });

  afterEach(() => t.teardownApp());

  it("Unknown format falls back to HTML template", async () => {
    await t.appFile(
      "config/routes.ts",
      `
        import { Trails } from "@blazetrails/trailties";
        Trails.application!.routes().draw(function () {
          this.get("pages/:id", { to: "pages#show" });
        });
`,
    );

    await t.appFile(
      "app/controllers/pages-controller.ts",
      `
        import { ApplicationController } from "./application-controller.ts";
        export class PagesController extends ApplicationController {
          static {
            this.layout(false);
          }

          show() {}
        }
`,
    );

    await t.appFile("app/views/pages/show.html.tse", "<%= params.get('id') %>\n");

    await t.get("/pages/foo", {}, { HTTPS: "on" });
    expect(t.lastResponse().status).toBe(200);

    await t.get("/pages/foo.bar", {}, { HTTPS: "on" });
    expect(t.lastResponse().status).toBe(200);
  });

  it("New formats and handlers are detected from initializers", async () => {
    await t.appFile(
      "config/routes.ts",
      `
        import { Trails } from "@blazetrails/trailties";
        Trails.application!.routes().draw(function () {
          this.root({ to: "pages#show" });
        });
`,
    );

    await t.appFile(
      "app/controllers/pages-controller.ts",
      `
        import { ApplicationController } from "./application-controller.ts";
        export class PagesController extends ApplicationController {
          static { this.layout(false); }

          async show() {
            await this.render("show", { formats: [":awesome"], handlers: [":rubby"] });
          }
        }
`,
    );

    await t.appFile(
      "app/views/pages/show.awesome.rubby",
      `
        const { rbInspect } = await import("@blazetrails/ruby-compat");
        const { format, handler } = this.currentTemplate;
        return rbInspect({ format, handler });
`,
    );

    await t.appFile(
      "config/initializers/mime-types.ts",
      `
        import { MimeType } from "@blazetrails/actionpack";
        MimeType.register("text/awesome", ":awesome");
`,
    );

    await t.appFile(
      "config/initializers/template-handlers.ts",
      `
        import { onLoad } from "@blazetrails/activesupport";
        import { Template } from "@blazetrails/actionview";
        import { constSet, TopLevel } from "@blazetrails/ruby-compat";
        const RubbyHandler = { call: (_: unknown, source: string) => source };
        constSet(TopLevel, "RubbyHandler", RubbyHandler);
        onLoad("action_view", () => Template.registerTemplateHandler("rubby", RubbyHandler));
`,
    );

    await t.trails("build");

    await t.get("/", {}, { HTTPS: "on" });
    expect(t.lastResponse().status).toBe(200);
    expect(t.lastResponse().body).toBe(
      rbInspect({ format: ":awesome", handler: constGet(TopLevel, "RubbyHandler") }),
    );
  });

  it("template content is dumped if rendered inline and a syntax error is encountered", async () => {
    await t.appFile("config/routes.ts", ROOT_TO_PAGES);

    await t.appFile(
      "app/controllers/pages-controller.ts",
      `
        import { ApplicationController } from "./application-controller.ts";
        export class PagesController extends ApplicationController {
          static { this.layout(false); }

          async show() {
            await this.render({ inline: "<% [ %>" });
          }
        }
`,
    );

    await t.app("development");

    await t.get("/", {}, { HTTPS: "on" });

    expect(t.lastResponse().status).toBe(500);
    const document = Nokogiri.HTML5.parse(t.lastResponse().body);
    const nodes = document.css("div.exception-message>div.message");

    expect(nodes.length).not.toBe(0);
    expect(nodes.first()!.text()).toBe(
      "Encountered a syntax error while rendering template: check <% [ %>\n",
    );
  });

  it("template content is not dumped when rendered from file and a syntax error is encountered", async () => {
    await t.appFile("config/routes.ts", ROOT_TO_PAGES);

    await t.appFile(
      "app/controllers/pages-controller.ts",
      `
        import { ApplicationController } from "./application-controller.ts";
        export class PagesController extends ApplicationController {
          static { this.layout(false); }

          show() {}
        }
`,
    );

    await t.appFile("app/views/pages/show.html.tse", "<% [ %>\n");

    await t.app("development");

    await t.get("/", {}, { HTTPS: "on" });

    expect(t.lastResponse().status).toBe(500);
    const document = Nokogiri.HTML5.parse(t.lastResponse().body);
    const nodes = document.css("div.exception-message>div.message");

    expect(nodes.length).not.toBe(0);
    expect(nodes.first()!.text()).toBe(
      "Encountered a syntax error while rendering template located at: app/views/pages/show.html.tse",
    );
  });
});
