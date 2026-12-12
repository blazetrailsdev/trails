import { beforeEach, describe, expect, it } from "vitest";
import { include } from "@blazetrails/ruby-compat/include";
import { Trails } from "@blazetrails/trailties";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { ControllerHelpers } from "../../lib/test/controller-helpers.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { createUser } from "../support/helpers.js";
import { ControllerTestCase } from "../support/http-method-compatibility.js";
import type { User } from "../trails-app/app/active-record/user.js";
import { RegistrationsController } from "../trails-app/app/controllers/custom/registrations-controller.js";

type Helpers = { signIn(resource: unknown): Promise<void> };

describe("CustomRegistrationsControllerTest", () => {
  useDeviseSchema();

  class CustomRegistrationsControllerTest extends ControllerTestCase {
    declare controller: RegistrationsController;

    static {
      this.tests(RegistrationsController);
      include(this, ControllerHelpers);
    }
  }

  const password = "password";
  let tc: CustomRegistrationsControllerTest & Helpers;
  let user: User;

  beforeEach(async ({ task }) => {
    tc = new CustomRegistrationsControllerTest(task.name) as typeof tc;
    await tc.beforeSetup();
    tc.routes = Trails.application!.routes();
    tc.request.env["devise.mapping"] = Devise.mappings.user;
    user = await createUser({ password, passwordConfirmation: password });
    await user.confirm();
  });

  it("yield resource to block on create success", async () => {
    await tc.post("create", {
      params: {
        user: { email: "user@example.org", password: "password", passwordConfirmation: "password" },
      },
    });
    expect(
      tc.controller.isCreateBlockCalled(),
      "create failed to yield resource to provided block",
    ).toBeTruthy();
  });

  it("yield resource to block on create failure", async () => {
    await tc.post("create", { params: { user: {} } });
    expect(
      tc.controller.isCreateBlockCalled(),
      "create failed to yield resource to provided block",
    ).toBeTruthy();
  });

  it("yield resource to block on update success", async () => {
    await tc.signIn(user);
    await tc.put("update", { params: { user: { currentPassword: password } } });
    expect(
      tc.controller.isUpdateBlockCalled(),
      "update failed to yield resource to provided block",
    ).toBeTruthy();
  });

  it("yield resource to block on update failure", async () => {
    await tc.signIn(user);
    await tc.put("update", { params: { user: {} } });
    expect(
      tc.controller.isUpdateBlockCalled(),
      "update failed to yield resource to provided block",
    ).toBeTruthy();
  });

  it("yield resource to block on new", async () => {
    await tc.get("new");
    expect(
      tc.controller.isNewBlockCalled(),
      "new failed to yield resource to provided block",
    ).toBeTruthy();
  });
});
