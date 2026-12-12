import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Proxy as WardenProxy } from "@blazetrails/warden";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { swap } from "../support/helpers.js";
import { IntegrationTest } from "../support/http-method-compatibility.js";
import type { RouteHelpers } from "../support/integration.js";
import "../support/integration.js";
import { User } from "../trails-app/app/active-record/user.js";

useDeviseSchema();

let t: IntegrationTest & RouteHelpers;

const isAuthenticated = (scope: string) => (t.warden() as WardenProxy).isAuthenticated(scope);
const text = () => t.doc.documentElement.textContent.replace(/\s+/g, " ");

beforeEach(async ({ task }) => {
  t = new IntegrationTest(task.name) as IntegrationTest & RouteHelpers;
  await t.beforeSetup();
});

afterEach(async () => {
  await t.beforeTeardown();
});

describe("AuthenticationSanityTest", () => {
  it("sign in should not run model validations", async () => {
    await t.signInAsUser();
    expect(User.validationsPerformed).toBeFalsy();
  });

  it("home should be accessible without sign in", async () => {
    await t.get("/", { headers: t.referer() });
    await t.followRedirects("/");
    t.assertResponse(":success");
    t.assertTemplate("home/index");
  });

  it("sign in as user should not authenticate admin scope", async () => {
    await t.signInAsUser();
    expect(await isAuthenticated("user")).toBeTruthy();
    expect(await isAuthenticated("admin")).toBeFalsy();
  });

  it("sign in as admin should not authenticate user scope", async () => {
    await t.signInAsAdmin();
    expect(await isAuthenticated("admin")).toBeTruthy();
    expect(await isAuthenticated("user")).toBeFalsy();
  });

  it("sign in as both user and admin at same time", async () => {
    await t.signInAsUser();
    await t.signInAsAdmin();
    expect(await isAuthenticated("user")).toBeTruthy();
    expect(await isAuthenticated("admin")).toBeTruthy();
  });

  it("sign out as user should not touch admin authentication if sign_out_all_scopes is false", async () => {
    await swap(Devise, { signOutAllScopes: false }, async () => {
      await t.signInAsUser();
      await t.signInAsAdmin();
      await t.delete(t.destroyUserSessionPath());
      expect(await isAuthenticated("user")).toBeFalsy();
      expect(await isAuthenticated("admin")).toBeTruthy();
    });
  });

  it("sign out as admin should not touch user authentication if sign_out_all_scopes is false", async () => {
    await swap(Devise, { signOutAllScopes: false }, async () => {
      await t.signInAsUser();
      await t.signInAsAdmin();
      await t.delete(t.destroyAdminSessionPath());
      expect(await isAuthenticated("admin")).toBeFalsy();
      expect(await isAuthenticated("user")).toBeTruthy();
    });
  });

  it("not signed in as admin should not be able to access admins actions", async () => {
    await t.get(t.adminsPath());
    t.assertRedirectedTo(t.newAdminSessionPath());
    expect(await isAuthenticated("admin")).toBeFalsy();
  });

  it("signed in as admin should be able to access admin actions", async () => {
    await t.signInAsAdmin();
    expect(await isAuthenticated("admin")).toBeTruthy();
    expect(await isAuthenticated("user")).toBeFalsy();
    await t.get(t.adminsPath());
    t.assertResponse(":success");
    t.assertTemplate("admins/index");
    expect(text()).toContain("Welcome Admin");
  });
});
