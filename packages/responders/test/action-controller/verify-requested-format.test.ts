import { beforeEach, describe, expect, it } from "vitest";
import { ActionController } from "@blazetrails/actionpack";
import { TestCase } from "@blazetrails/actionpack/testing";
import { ApplicationController, Routes } from "../test-helper.js";

class ThingsController extends ApplicationController {
  static {
    this.clearRespondTo();

    this.respondTo("js");
    this.respondTo("html", { only: ["show", "new"] });

    this.beforeAction(":verifyRequestedFormatBang");
  }

  called: boolean | undefined;

  async action() {
    this.called = true;
    await this.render({ inline: this.actionName });
  }

  index() {
    return this.action();
  }

  show() {
    return this.action();
  }

  new() {
    return this.action();
  }
}

class VerifyRequestedFormatTest extends TestCase {
  declare controller: ThingsController;

  static {
    this.tests(ThingsController);
  }
}

describe("VerifyRequestedFormatTest", () => {
  let tc: VerifyRequestedFormatTest;

  beforeEach(async ({ task }) => {
    tc = new VerifyRequestedFormatTest(task.name);
    await tc.beforeSetup();
    tc.routes = Routes;
  });

  it("strict mode shouldnt call action", async () => {
    await expect(tc.get("index")).rejects.toThrow(ActionController.UnknownFormat);

    expect(tc.controller.called).toBeFalsy();
  });

  it("strict mode calls action with right format", async () => {
    await tc.get("index", { format: "js" });

    expect(tc.controller.called).toBeTruthy();
  });

  it("strict mode respects only option", async () => {
    await tc.get("show", { format: "html" });

    expect(tc.controller.called).toBeTruthy();
  });
});
