import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { camelize } from "@blazetrails/activesupport";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import "../test-helper.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { teardown } from "../support/helpers.js";
import { ControllerTestCase } from "../support/http-method-compatibility.js";
import { User } from "../trails-app/app/active-record/user.js";
import { ApplicationController } from "../trails-app/app/controllers/application-controller.js";

describe("OmniAuthRoutesTest", () => {
  useDeviseSchema();

  class OmniAuthRoutesTest extends ControllerTestCase {
    static {
      this.tests(ApplicationController);
    }
  }

  let tc: OmniAuthRoutesTest;

  beforeEach(async ({ task }) => {
    tc = new OmniAuthRoutesTest(task.name);
    await tc.beforeSetup();
  });

  afterEach(async () => {
    await teardown(tc);
  });

  const send = (name: string, ...args: unknown[]): unknown =>
    rbFSend(tc.controller, camelize(name, "lower"), ...args);

  function assertPath(action: string, provider: string, withParam = true): void {
    expect(send(action, "user", provider)).toEqual(send(`user_${provider}_${action}`));

    expect(send(action, new User(), provider)).toEqual(send(`user_${provider}_${action}`));

    if (withParam) {
      expect(send(action, "user", provider, { param: 123 })).toEqual(
        send(`user_${provider}_${action}`, { param: 123 }),
      );
    }
  }

  // BLOCKED: devise-test-app-initializer-omniauth-providers
  it.skip("should alias omniauth_callback to mapped user auth_callback", () => {
    assertPath("omniauth_callback_path", "facebook");
  });

  // BLOCKED: devise-test-app-initializer-omniauth-providers
  it.skip("should alias omniauth_authorize to mapped user auth_authorize", () => {
    assertPath("omniauth_authorize_path", "facebook", false);
  });

  // BLOCKED: devise-test-app-initializer-omniauth-providers
  it.skip("should generate authorization path", () => {
    expect(send("omniauth_authorize_path", "user", "facebook")).toMatch("/users/auth/facebook");

    expect(() => send("omniauth_authorize_path", "user", "github")).toThrow(NoMethodError);
  });

  // BLOCKED: devise-test-app-initializer-omniauth-providers
  it.skip("should generate authorization path for named open_id omniauth", () => {
    expect(send("omniauth_authorize_path", "user", "google")).toMatch("/users/auth/google");
  });

  // BLOCKED: devise-test-app-initializer-omniauth-providers
  it.skip("should generate authorization path with params", () => {
    expect(
      send("omniauth_authorize_path", "user", "openid", { openid_url: "http://yahoo.com" }),
    ).toMatch("/users/auth/openid?openid_url=http%3A%2F%2Fyahoo.com");
  });

  // BLOCKED: devise-test-app-initializer-omniauth-providers
  it.skip('should not add a "?" if no param was sent', () => {
    expect(send("omniauth_authorize_path", "user", "openid")).toEqual("/users/auth/openid");
  });
});
