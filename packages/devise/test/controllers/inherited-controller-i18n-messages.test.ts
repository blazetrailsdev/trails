import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TestCase } from "@blazetrails/actionpack/testing";
import { I18n } from "@blazetrails/activesupport";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { SessionsController } from "../../lib/app/controllers/devise/sessions-controller.js";
import { teardown } from "../support/helpers.js";

class SessionsInheritedController extends SessionsController {
  testI18nScope(): Promise<void> {
    return this.setFlashMessage("notice", "signed_in");
  }
}

class AnotherInheritedController extends SessionsInheritedController {
  /** @internal */
  protected override translationScope(): string {
    return "another";
  }
}

function setup(tc: TestCase): void {
  const controller = tc.controller as unknown as { request: { env: Record<string, unknown> } };
  controller.request.env["warden"] = {};
  controller.request.env["devise.mapping"] = Devise.mappings["user"];
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("InheritedControllerTest", () => {
  class InheritedControllerTest extends TestCase {
    declare controller: SessionsInheritedController;

    static {
      this.tests(SessionsInheritedController);
    }
  }

  let tc: InheritedControllerTest;

  beforeEach(async ({ task }) => {
    tc = new InheritedControllerTest(task.name);
    await tc.beforeSetup();
    setup(tc);
  });

  afterEach(async () => {
    await teardown(tc);
  });

  it("I18n scope is inherited from Devise::Sessions", async () => {
    const t = vi.spyOn(I18n, "t").mockReturnValue(null);
    await tc.controller.testI18nScope();
    expect(t).toHaveBeenCalledWith(
      "user.signed_in",
      expect.objectContaining({ scope: "devise.sessions" }),
    );
  });
});

describe("AnotherInheritedControllerTest", () => {
  class AnotherInheritedControllerTest extends TestCase {
    declare controller: AnotherInheritedController;

    static {
      this.tests(AnotherInheritedController);
    }
  }

  let tc: AnotherInheritedControllerTest;

  beforeEach(async ({ task }) => {
    tc = new AnotherInheritedControllerTest(task.name);
    await tc.beforeSetup();
    setup(tc);
  });

  afterEach(async () => {
    await teardown(tc);
  });

  it("I18n scope is overridden", async () => {
    const t = vi.spyOn(I18n, "t").mockReturnValue(null);
    await tc.controller.testI18nScope();
    expect(t).toHaveBeenCalledWith("user.signed_in", expect.objectContaining({ scope: "another" }));
  });
});
