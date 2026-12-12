import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActionController } from "@blazetrails/actionpack";
import { TestResponse } from "@blazetrails/actionpack/testing";
import { Response } from "@blazetrails/rack";
import { include } from "@blazetrails/ruby-compat/include";
import { Trails } from "@blazetrails/trailties";
import { Strategies, StrategiesBase, type Proxy as WardenProxy } from "@blazetrails/warden";
import "../test-helper.js";
import { ControllerHelpers } from "../../lib/test/controller-helpers.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { ControllerTestCase } from "../support/http-method-compatibility.js";

class CustomStrategyController extends ActionController.Base {
  declare warden: WardenProxy;

  async new(): Promise<void> {
    await this.warden.authenticateBang("custom_strategy");
  }
}

class CustomStrategy extends StrategiesBase {
  authenticateBang(): void {
    const customHeaders = { "X-FOO": "BAR" };
    const response = new Response("BAD REQUEST", 400, customHeaders);
    this.customBang(response.finish());
  }
}

describe("CustomStrategyTest", () => {
  useDeviseSchema();

  class CustomStrategyTest extends ControllerTestCase {
    static {
      this.tests(CustomStrategyController);
      include(this, ControllerHelpers);
    }
  }

  let tc: CustomStrategyTest;

  beforeEach(async ({ task }) => {
    tc = new CustomStrategyTest(task.name);
    await tc.beforeSetup();
    tc.routes = Trails.application!.routes();
    Strategies.add("custom_strategy", CustomStrategy);
  });

  afterEach(() => {
    delete Strategies._strategies().custom_strategy;
  });

  it("custom strategy can return its own status code", async () => {
    const ret = await tc.get("new");

    expect(ret instanceof TestResponse).toBeTruthy();

    tc.assertResponse(400);
  });

  it("custom strategy can return custom headers", async () => {
    const ret = await tc.get("new");

    expect(ret instanceof TestResponse).toBeTruthy();

    expect(tc.response.headers.get("X-FOO")).toEqual("BAR");
  });
});
