import "@blazetrails/trailties/trailties/action-controller";
import { ActionController, type Mapper } from "@blazetrails/actionpack";
import { SystemTestCase } from "@blazetrails/actionpack/system-testing";
import { Logger } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Application, Trails } from "@blazetrails/trailties";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Server, vite } from "../../../../actionpack/lib/action-dispatch/system-testing/server.js";
import { teardownSystemTest } from "../../../../actionpack/test/support/teardown-system-test.js";
import { Flipper } from "../../../lib/flipper.js";
import { TestHelp } from "../../../lib/test-help.js";

Server.silencePuma = true;
vite.vitest = await import("vitest");
vite.createServer = (await import("vite")).createServer;
vite.playwright = await import("playwright");

constSet(
  TopLevel,
  "FeaturesController",
  class FeaturesController extends ActionController.Base {
    async index(): Promise<void> {
      await this.render({ json: (await Flipper.isEnabled("test")) ? "Enabled" : "Disabled" });
    }
  },
);

class TestApp extends Application {}
TestApp.calledFrom(import.meta.dirname);
const testApp = (Trails.application = TestApp.instance());
testApp.config.loadDefaults(`${Trails.RAILS_VERSION.MAJOR}.${Trails.RAILS_VERSION.MINOR}`);
testApp.config.eagerLoad = false;
testApp.config.logger = new Logger(new StringIO());
testApp.routes().append(function (this: Mapper) {
  this.root({ to: "features#index" });
});
await testApp.initializeBang();

class TestHelpTest extends SystemTestCase {}
TestHelpTest.drivenBy("cuprite", { options: { timeout: 60_000 } });

describe("TestHelpTest", () => {
  let t: TestHelpTest;

  beforeEach(async () => {
    TestHelp.flipperConfigure();

    Trails.application = testApp;
    await SystemTestCase.startApplication();
    t = new TestHelpTest(expect.getState().currentTestName!);
  });

  afterEach((context) => teardownSystemTest(t, context));

  it("configures a shared adapter between tests and app", async () => {
    const page = await t.page();
    await Flipper.disable("test");
    await page.goto(new URL("/", vite.url).href);
    await expect.element(page.locator("body")).toHaveTextContent("Disabled");

    await Flipper.enable("test");
    await page.goto(new URL("/", vite.url).href);
    await expect.element(page.locator("body")).toHaveTextContent("Enabled");
  }, 60_000);
});
