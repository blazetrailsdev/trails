import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { setTemplateCompiler } from "@blazetrails/actionview/template.js";
import { Methods } from "@blazetrails/rack-test";
import { File } from "@blazetrails/ruby-compat/file";
import { include } from "@blazetrails/ruby-compat/include";
import type { Generation, Rack } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

type Host = Generation &
  Omit<Rack, "get"> & {
    get(path: string): Promise<unknown>;
    lastResponse(): { status: number; body: string };
  };

class ViewReloadingTrailsTest extends TestCase {}
include(ViewReloadingTrailsTest, Isolation);
include(ViewReloadingTrailsTest, Methods);
registerSpecType(/^ViewReloadingTrailsTest$/, ViewReloadingTrailsTest);

describe("ViewReloadingTrailsTest", { timeout: 120_000 }, () => {
  let t: Host;

  beforeEach(async () => {
    t = new ViewReloadingTrailsTest("test") as unknown as Host;
    await t.buildApp();
  });

  afterEach(() => t.teardownApp());

  it("a view rebuilt after a request has seen its edit is shown by the next one", async () => {
    await t.appFile(
      "config/routes.ts",
      `import { Trails } from "@blazetrails/trailties";
Trails.application!.routes().draw(function () {
  this.get("pages/:id", { to: "pages#show" });
});
`,
    );
    await t.appFile(
      "app/controllers/pages-controller.ts",
      `import { ApplicationController } from "./application-controller.ts";
export class PagesController extends ApplicationController {
  static {
    this.layout(false);
  }

  show() {}
}
`,
    );
    const source = "app/views/pages/show.html.tse";
    const compiled = ".trails/views/pages/show.html.tse.js";
    await t.appFile(source, "Before!");
    await t.appFile(compiled, "Before!");
    const root = await t.appPath();
    setTemplateCompiler(async () => {
      const body = File.read(`${root}/${compiled}`);
      return { default: () => body };
    });
    const show = async (): Promise<string> => {
      await t.get("/pages/foo");
      expect(t.lastResponse().status, t.lastResponse().body).toBe(200);
      return t.lastResponse().body.trim();
    };

    await t.app("development");

    expect(await show()).toBe("Before!");
    await t.appFile(source, "After!");
    expect(await show()).toBe("Before!");
    await t.appFile(compiled, "After!");
    expect(await show()).toBe("After!");
  });
});
