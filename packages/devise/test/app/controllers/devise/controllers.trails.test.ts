import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TestCase } from "@blazetrails/actionpack/testing";
import { HashWithIndifferentAccess } from "@blazetrails/activesupport";
import { rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import "../../../test-helper.js";
import { Devise } from "../../../../lib/index.js";
import { ConfirmationsController } from "../../../../lib/app/controllers/devise/confirmations-controller.js";
import { PasswordsController } from "../../../../lib/app/controllers/devise/passwords-controller.js";
import { RegistrationsController } from "../../../../lib/app/controllers/devise/registrations-controller.js";
import { OmniauthCallbacksController } from "../../../../lib/app/controllers/devise/omniauth-callbacks-controller.js";
import { UnlocksController } from "../../../../lib/app/controllers/devise/unlocks-controller.js";
import { useDeviseSchema } from "../../../orm/active-record.js";
import { teardown, swap } from "../../../support/helpers.js";
import { IntegrationTest } from "../../../support/http-method-compatibility.js";
import type { RouteHelpers } from "../../../support/integration.js";
import "../../../support/integration.js";
import { User } from "../../../trails-app/app/active-record/user.js";

type Internals = Record<string, (...args: unknown[]) => unknown> & {
  request: { env: Record<string, unknown> };
};

let tc: TestCase | IntegrationTest;

async function build(klass: unknown, name: string): Promise<Internals> {
  class ControllerTest extends TestCase {
    static {
      this.tests(klass as never);
    }
  }
  tc = new ControllerTest(name);
  await tc.beforeSetup();
  const controller = tc.controller as unknown as Internals;
  controller.request.env["devise.mapping"] = Devise.mappings["user"];
  return controller;
}

function stub(controller: object, name: string, impl: (...args: unknown[]) => unknown) {
  const fn = vi.fn(impl);
  Object.defineProperty(controller, name, { value: fn, configurable: true });
  return fn;
}

describe("Devise controllers", () => {
  useDeviseSchema();

  let resource: { errors: { isEmpty(): boolean } };

  beforeEach(() => {
    resource = { errors: { isEmpty: () => true } };
  });

  afterEach(async () => {
    await teardown(tc);
  });

  for (const [klass, finder] of [
    [ConfirmationsController, "confirmByToken"],
    [UnlocksController, "unlockAccessByToken"],
  ] as const) {
    it(`${klass.name}#show hands respondWithNavigational a block on both arms`, async ({
      task,
    }) => {
      const controller = await build(klass, task.name);
      stub(controller, "resourceClass", () => ({ [finder]: async () => resource }));
      const respond = stub(controller, "respondWithNavigational", async () => undefined);

      await controller.show();
      resource.errors.isEmpty = () => false;
      await controller.show();

      expect(respond).toHaveBeenCalledTimes(2);
      for (const call of respond.mock.calls) expect(rbBlockGivenP(call.at(-1))).toBe(true);
    });
  }

  it("RegistrationsController#destroy hands respondWithNavigational a block", async ({ task }) => {
    const controller = await build(RegistrationsController, task.name);
    stub(controller, "resource", () => ({ destroy: async () => undefined }));
    stub(controller, "signOut", async () => true);
    stub(controller, "setFlashMessageBang", async () => undefined);
    const respond = stub(controller, "respondWithNavigational", async () => undefined);

    await controller.destroy();

    expect(rbBlockGivenP(respond.mock.calls[0].at(-1))).toBe(true);
  });

  it("PasswordsController#edit writes the reset_password_token attribute", async ({ task }) => {
    const controller = await build(PasswordsController, task.name);
    Object.defineProperty(controller, "params", {
      value: { get: (key: string) => (key === "reset_password_token" ? "abcdef" : null) },
    });

    controller.edit();

    expect((controller.resource() as User).reset_password_token).toBe("abcdef");
  });

  it("RegistrationsController reads the sanitized password to decide on sign in", async ({
    task,
  }) => {
    const controller = await build(RegistrationsController, task.name);
    stub(
      controller,
      "accountUpdateParams",
      () => new HashWithIndifferentAccess({ password: "12345678" }),
    );

    await swap(User, { signInAfterChangePassword: false }, () => {
      expect(controller.isSignInAfterChangePassword()).toBe(false);
    });
  });

  it("RegistrationsController#create flashes signed_up_but_ the inactive message", async ({
    task,
  }) => {
    const controller = await build(RegistrationsController, task.name);
    const inactive = {
      save: async () => true,
      isPersisted: () => true,
      isActiveForAuthentication: () => false,
      inactiveMessage: () => ":unconfirmed",
    };
    stub(controller, "signUpParams", () => ({}));
    stub(controller, "resourceClass", () => ({ newWithSession: () => inactive }));
    stub(controller, "expireDataAfterSignInBang", async () => undefined);
    stub(controller, "afterInactiveSignUpPathFor", () => "/");
    stub(controller, "respondWith", async () => undefined);
    const flash = stub(controller, "setFlashMessageBang", async () => undefined);

    await controller.create();

    expect(flash).toHaveBeenCalledWith("notice", "signed_up_but_unconfirmed");
  });

  it("answers JSON unlock and sign out requests with their status", async ({ task }) => {
    const t = new IntegrationTest(task.name) as IntegrationTest & RouteHelpers;
    tc = t;
    await t.beforeSetup();
    await t.get(t.userUnlockPath({ format: "json", unlock_token: "invalid_token" }));
    expect(t.response.status).toBe(422);
    await t.signInAsUser();
    await t.delete(t.destroyUserSessionPath({ format: "json" }));
    expect(t.response.status).toBe(204);
    await t.delete(t.destroyUserSessionPath({ format: "json" }));
    expect(t.response.status).toBe(401);
  });
  it("OmniauthCallbacksController humanizes the omniauth error into the failure flash", async ({
    task,
  }) => {
    const controller = await build(OmniauthCallbacksController, task.name);
    const env = controller.request.env;
    env["omniauth.error.strategy"] = { name: () => "facebook" };
    env["omniauth.error.type"] = "invalid_credentials";
    env["omniauth.error"] = null;
    const flash = stub(controller, "setFlashMessageBang", async () => undefined);
    const redirect = stub(controller, "redirectTo", async () => undefined);

    await controller.failure();

    expect(flash).toHaveBeenCalledWith("alert", "failure", {
      kind: "Facebook",
      reason: "Invalid credentials",
    });
    expect(redirect).toHaveBeenCalledWith("/users/sign-in");

    env["omniauth.error"] = { errorReason: "access_denied", error: "ignored" };
    await controller.failure();
    expect(flash.mock.calls[1][2]).toEqual({ kind: "Facebook", reason: "Access denied" });

    env["omniauth.error"] = { error: "bad_token" };
    await controller.failure();
    expect(flash.mock.calls[2][2]).toEqual({ kind: "Facebook", reason: "Bad token" });
  });

  it("OmniauthCallbacksController is autoloaded under Devise", () => {
    expect(Devise.OmniauthCallbacksController).toBe(OmniauthCallbacksController);
  });
});
