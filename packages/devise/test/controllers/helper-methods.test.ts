import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActionController } from "@blazetrails/actionpack";
import { include } from "@blazetrails/activesupport";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { teardown } from "../support/helpers.js";
import { ControllerTestCase } from "../support/http-method-compatibility.js";

class ApiController extends ActionController.Metal {
  static {
    include(this, Devise.Controllers.Helpers!);
  }
}

describe("HelperMethodsTest", () => {
  class HelperMethodsTest extends ControllerTestCase {
    static {
      this.tests(ApiController);
    }
  }

  let tc: HelperMethodsTest;

  beforeEach(async ({ task }) => {
    tc = new HelperMethodsTest(task.name);
    await tc.beforeSetup();
  });

  afterEach(async () => {
    await teardown(tc);
  });

  it("includes Devise::Controllers::Helpers", () => {
    expect(rbModAncestors(tc.controller.constructor as typeof ApiController)).toContain(
      Devise.Controllers.Helpers,
    );
  });

  it("does not respond_to helper or helper_method", () => {
    expect(rbObjRespondTo(tc.controller.constructor, "helper")).toBe(false);
    expect(rbObjRespondTo(tc.controller.constructor, "helperMethod")).toBe(false);
  });

  it("defines methods like current_user", () => {
    expect(rbObjRespondTo(tc.controller, "currentUser")).toBe(true);
  });
});
