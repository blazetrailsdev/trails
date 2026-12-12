import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { include } from "@blazetrails/ruby-compat/include";
import { Trails } from "@blazetrails/trailties";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { PasswordsController } from "../../lib/app/controllers/devise/passwords-controller.js";
import { ControllerHelpers } from "../../lib/test/controller-helpers.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { createUser } from "../support/helpers.js";
import { ControllerTestCase } from "../support/http-method-compatibility.js";
import { User } from "../trails-app/app/active-record/user.js";

describe("PasswordsControllerTest", () => {
  useDeviseSchema();

  class PasswordsControllerTest extends ControllerTestCase {
    static {
      this.tests(PasswordsController);
      include(this, ControllerHelpers);
    }
  }

  let tc: PasswordsControllerTest;
  let user: User;
  let raw: string;

  beforeEach(async ({ task }) => {
    tc = new PasswordsControllerTest(task.name);
    await tc.beforeSetup();
    tc.routes = Trails.application!.routes();
    tc.request.env["devise.mapping"] = Devise.mappings.user;
    user = await createUser();
    await user.confirm();
    raw = await user.sendResetPasswordInstructions();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function putUpdateWithParams(): Promise<void> {
    await tc.put("update", {
      params: {
        user: {
          reset_password_token: raw,
          password: "1234567",
          passwordConfirmation: "1234567",
        },
      },
    });
  }

  it("redirect to after_sign_in_path_for if after_resetting_password_path_for is not overridden", async () => {
    await putUpdateWithParams();
    tc.assertRedirectedTo("http://test.host/");
  });

  it("redirect accordingly if after_resetting_password_path_for is overridden", async () => {
    const customPath = "http://custom.path/";
    vi.spyOn(
      PasswordsController.prototype as unknown as {
        afterResettingPasswordPathFor(resource: User): string;
      },
      "afterResettingPasswordPathFor",
    ).mockImplementation((resource) => new Map([[user.id, customPath]]).get(resource.id)!);

    await putUpdateWithParams();
    tc.assertRedirectedTo(customPath);
  });

  it("calls after_database_authentication callback after sign_in immediately after password update", async () => {
    const afterDatabaseAuthentication = vi.spyOn(User.prototype, "afterDatabaseAuthentication");
    await putUpdateWithParams();
    expect(afterDatabaseAuthentication).toHaveBeenCalledOnce();
  });
});
