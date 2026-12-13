import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Base64 } from "@blazetrails/ruby-compat/base64";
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

const isAuthenticated = (scope: string) => (t.warden() as WardenProxy).isAuthenticated(scope);

beforeEach(async ({ task }) => {
  t = new IntegrationTest(task.name) as IntegrationTest & RouteHelpers;
  await t.beforeSetup();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await teardown(t);
});

describe("HttpAuthenticationTest", () => {
  async function signInAsNewUserWithHttp(
    username = "user@test.com",
    password = "12345678",
  ): Promise<User> {
    const user = await t.createUser();
    await t.get(t.usersPath({ format: "json" }), {
      headers: { HTTP_AUTHORIZATION: `Basic ${Base64.encode64(`${username}:${password}`)}` },
    });
    return user;
  }

  async function addOauth2Header(): Promise<void> {
    const user = await t.createUser();
    await t.get(t.usersPath({ format: "json" }), {
      headers: { HTTP_AUTHORIZATION: `OAuth ${Base64.encode64(`${user.email}:12345678`)}` },
    });
  }

  it("sign in with HTTP should not run model validations", async () => {
    await signInAsNewUserWithHttp();

    expect(User.validationsPerformed).toBeFalsy();
  });

  it("handles unverified requests gets rid of caches but continues signed in", async () => {
    await swap(ApplicationController, { allowForgeryProtection: true }, async () => {
      await t.createUser();
      await t.post(t.exhibitUserUrl(1), {
        headers: { HTTP_AUTHORIZATION: `Basic ${Base64.encode64("user@test.com:12345678")}` },
      });
      expect(await isAuthenticated("user")).toBeTruthy();
      expect(t.response.body).toEqual("User is authenticated");
    });
  });

  it("sign in should authenticate with http", async () => {
    await swap(Devise, { skipSessionStorage: [] }, async () => {
      await signInAsNewUserWithHttp();
      t.assertResponse(200);
      expect(t.response.body).toMatch('"email":"user@test.com"');
      expect(await isAuthenticated("user")).toBeTruthy();

      await t.get(t.usersPath({ format: "json" }));
      t.assertResponse(200);
    });
  });

  it("sign in should authenticate with http but not emit a cookie if skipping session storage", async () => {
    await swap(Devise, { skipSessionStorage: ["httpAuth"] }, async () => {
      await signInAsNewUserWithHttp();
      t.assertResponse(200);
      expect(t.response.body).toMatch('"email":"user@test.com"');
      expect(await isAuthenticated("user")).toBeTruthy();

      await t.get(t.usersPath({ format: "json" }));
      t.assertResponse(401);
    });
  });

  it("returns a custom response with www-authenticate header on failures", async () => {
    await signInAsNewUserWithHttp("unknown");
    expect(t.response.status).toEqual(401);
    expect(t.response.headers.get("WWW-Authenticate")).toEqual('Basic realm="Application"');
  });

  it("uses the request format as response content type", async () => {
    await signInAsNewUserWithHttp("unknown");
    expect(t.response.status).toEqual(401);
    expect(t.response.headers.get("Content-Type")).toEqual("application/json; charset=utf-8");
    expect(t.response.body).toMatch('"error":"Invalid email or password."');
  });

  it("returns a custom response with www-authenticate and chosen realm", async () => {
    await swap(Devise, { httpAuthenticationRealm: "MyApp" }, async () => {
      await signInAsNewUserWithHttp("unknown");
      expect(t.response.status).toEqual(401);
      expect(t.response.headers.get("WWW-Authenticate")).toEqual('Basic realm="MyApp"');
    });
  });

  it("sign in should authenticate with http even with specific authentication keys", async () => {
    await swap(Devise, { authenticationKeys: ["username"] }, async () => {
      await signInAsNewUserWithHttp("usertest");
      t.assertResponse(":success");
      expect(t.response.body).toMatch('"email":"user@test.com"');
      expect(await isAuthenticated("user")).toBeTruthy();
    });
  });

  it("it uses appropriate authentication_keys when configured with hash", async () => {
    await swap(Devise, { authenticationKeys: { username: false, email: false } }, async () => {
      await signInAsNewUserWithHttp("usertest");
      t.assertResponse(":success");
      expect(t.response.body).toMatch('"email":"user@test.com"');
      expect(await isAuthenticated("user")).toBeTruthy();
    });
  });

  it("it uses the appropriate key when configured explicitly", async () => {
    const authenticationKeys = { email: false, username: false };
    await swap(Devise, { authenticationKeys, httpAuthenticationKey: "username" }, async () => {
      await signInAsNewUserWithHttp("usertest");
      t.assertResponse(":success");
      expect(t.response.body).toMatch('"email":"user@test.com"');
      expect(await isAuthenticated("user")).toBeTruthy();
    });
  });

  it("test request with oauth2 header doesnt get mistaken for basic authentication", async () => {
    await swap(Devise, { httpAuthenticatable: true }, async () => {
      await addOauth2Header();
      expect(t.response.status).toEqual(401);
      expect(t.response.headers.get("WWW-Authenticate")).toEqual('Basic realm="Application"');
    });
  });
});
