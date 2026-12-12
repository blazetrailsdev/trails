import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ControllerTestRequest as TestRequest } from "@blazetrails/actionpack/testing";
import { days, years } from "@blazetrails/activesupport";
import { travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import type { Time } from "@blazetrails/date";
import { Trails } from "@blazetrails/trailties";
import type { Proxy as WardenProxy } from "@blazetrails/warden";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { teardown, swap } from "../support/helpers.js";
import { IntegrationTest } from "../support/http-method-compatibility.js";
import type { RouteHelpers } from "../support/integration.js";
import "../support/integration.js";
import { ApplicationController } from "../trails-app/app/controllers/application-controller.js";
import { User } from "../trails-app/app/active-record/user.js";

useDeviseSchema();

let t: IntegrationTest & RouteHelpers;

const warden = () => t.warden() as WardenProxy;
const requestCookies = () => t.request.cookies as Record<string, string>;

beforeEach(async ({ task }) => {
  t = new IntegrationTest(task.name) as IntegrationTest & RouteHelpers;
  await t.beforeSetup();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await teardown(t);
});

describe("RememberMeTest", () => {
  async function createUserAndRemember(addToToken = ""): Promise<User> {
    const user = await t.createUser();
    await user.rememberMeBang();
    const rawCookie = User.serializeIntoCookie(user);
    rawCookie[1] += addToToken;
    t.cookies.set("remember_user_token", generateSignedCookie(rawCookie));
    return user;
  }

  function generateSignedCookie(rawCookie: unknown): string {
    const request = TestRequest.create(class {});
    request.cookieJar().signed.set("raw_cookie", rawCookie);
    return request.cookieJar().get("raw_cookie") as string;
  }

  it("do not remember the user if they have not checked remember me option", async () => {
    await t.signInAsUser();
    expect(requestCookies()["remember_user_cookie"]).toBeNil();
  });

  it("handle unverified requests gets rid of caches", async () => {
    await swap(ApplicationController, { allowForgeryProtection: true }, async () => {
      await t.post(t.exhibitUserUrl(1));
      expect(await warden().isAuthenticated("user")).toBeFalsy();

      await createUserAndRemember();
      await t.post(t.exhibitUserUrl(1));
      expect(t.response.body).toEqual("User is not authenticated");
      expect(await warden().isAuthenticated("user")).toBeFalsy();
    });
  });

  it("handle unverified requests does not create cookies on sign in", async () => {
    await swap(ApplicationController, { allowForgeryProtection: true }, async () => {
      await t.get(t.newUserSessionPath());
      expect(await t.request.session.get("_csrf_token")).toBeTruthy();

      await t.post(t.userSessionPath(), {
        params: {
          authenticity_token: "oops",
          user: { email: "jose.valim@gmail.com", password: "123456", rememberMe: "1" },
        },
      });
      expect(await warden().isAuthenticated("user")).toBeFalsy();
      expect(requestCookies()["remember_user_token"]).toBeFalsy();
    });
  });

  it("generate remember token after sign in", async () => {
    await t.signInAsUser({ rememberMe: true });
    expect(requestCookies()["remember_user_token"]).toBeTruthy();
  });

  it("generate remember token after sign in setting cookie options", async () => {
    await swap(Devise, { rememberableOptions: { domain: "omg.somewhere.com" } }, async () => {
      await t.signInAsUser({ rememberMe: true });
      expect(requestCookies()["remember_user_token"]).toBeNil();
    });
  });

  it("generate remember token with a custom key", async () => {
    await swap(Devise, { rememberableOptions: { key: "v1lat_token" } }, async () => {
      await t.signInAsUser({ rememberMe: true });
      expect(requestCookies()["v1lat_token"]).toBeTruthy();
    });
  });

  it("generate remember token after sign in setting session options", async () => {
    try {
      Trails.configuration!.sessionOptions.domain = "omg.somewhere.com";
      await t.signInAsUser({ rememberMe: true });
      expect(requestCookies()["remember_user_token"]).toBeNil();
    } finally {
      delete Trails.configuration!.sessionOptions.domain;
    }
  });

  it("remember the user before sign in", async () => {
    const user = await createUserAndRemember();
    await t.get(t.usersPath());
    t.assertResponse(":success");
    expect(await warden().isAuthenticated("user")).toBeTruthy();
    expect(user.equals(await warden().user("user"))).toBeTruthy();
  });

  it("remember the user before sign up and redirect them to their home", async () => {
    await createUserAndRemember();
    await t.get(t.newUserRegistrationPath());
    expect(await warden().isAuthenticated("user")).toBeTruthy();
    t.assertRedirectedTo(t.rootPath());
  });

  it("does not extend remember period through sign in", async () => {
    await swap(Devise, { extendRememberPeriod: true, rememberFor: years(1) }, async () => {
      const user = await t.createUser();
      await user.rememberMeBang();

      const old = days(10).ago();
      user.remember_created_at = old as Time;
      await user.save();

      await t.signInAsUser({ rememberMe: true });
      await user.reload();

      expect(user.equals(await warden().user("user"))).toBeTruthy();
      expect(user.remember_created_at!.toI()).toEqual(old.toI());
    });
  });

  it("extends remember period when extend remember period config is true", async () => {
    await swap(Devise, { extendRememberPeriod: true, rememberFor: years(1) }, async () => {
      await createUserAndRemember();
      let oldRememberToken = null;

      await travelTo.call(t, days(1).ago(), {}, async () => {
        await t.get(t.rootPath());
        oldRememberToken = requestCookies()["remember_user_token"];
      });

      await t.get(t.rootPath());
      const currentRememberToken = requestCookies()["remember_user_token"];

      expect(currentRememberToken).not.toEqual(oldRememberToken);
    });
  });

  it("does not extend remember period when extend period config is false", async () => {
    await swap(Devise, { extendRememberPeriod: false, rememberFor: years(1) }, async () => {
      await createUserAndRemember();
      let oldRememberToken = null;

      await travelTo.call(t, days(1).ago(), {}, async () => {
        await t.get(t.rootPath());
        oldRememberToken = requestCookies()["remember_user_token"];
      });

      await t.get(t.rootPath());
      const currentRememberToken = requestCookies()["remember_user_token"];

      expect(currentRememberToken).toEqual(oldRememberToken);
    });
  });

  it("do not remember other scopes", async () => {
    await createUserAndRemember();
    await t.get(t.rootPath());
    t.assertResponse(":success");
    expect(await warden().isAuthenticated("user")).toBeTruthy();
    expect(await warden().isAuthenticated("admin")).toBeFalsy();
  });

  it("do not remember with invalid token", async () => {
    await createUserAndRemember("add");
    await t.get(t.usersPath());
    expect(await warden().isAuthenticated("user")).toBeFalsy();
    t.assertRedirectedTo(t.newUserSessionPath());
  });

  it("do not remember with expired token", async () => {
    await createUserAndRemember();
    await swap(Devise, { rememberFor: days(0) }, async () => {
      await t.get(t.usersPath());
      expect(await warden().isAuthenticated("user")).toBeFalsy();
      t.assertRedirectedTo(t.newUserSessionPath());
    });
  });

  it("do not remember the user anymore after forget", async () => {
    await createUserAndRemember();
    await t.get(t.usersPath());
    expect(await warden().isAuthenticated("user")).toBeTruthy();

    await t.delete(t.destroyUserSessionPath());
    expect(await warden().isAuthenticated("user")).toBeFalsy();
    expect(warden().cookies().get("remember_user_token")).toBeNil();

    await t.get(t.usersPath());
    expect(await warden().isAuthenticated("user")).toBeFalsy();
  });

  it("changing user password expires remember me token", async () => {
    const user = await createUserAndRemember();
    user.password = "another_password";
    user.passwordConfirmation = "another_password";
    await user.saveBang();

    await t.get(t.usersPath());
    expect(await warden().isAuthenticated("user")).toBeFalsy();
  });

  it("valid sign in calls after_remembered callback", async () => {
    const user = await createUserAndRemember();

    const serializeFromCookie = vi.spyOn(User, "serializeFromCookie").mockResolvedValue(user);
    const afterRemembered = vi.spyOn(user, "afterRemembered").mockImplementation(() => {});

    await t.get(t.newUserRegistrationPath());
    expect(serializeFromCookie).toHaveBeenCalledOnce();
    expect(afterRemembered).toHaveBeenCalledOnce();
  });
});
