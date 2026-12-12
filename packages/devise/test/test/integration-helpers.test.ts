import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Proxy as WardenProxy } from "@blazetrails/warden";
import { include } from "@blazetrails/ruby-compat/include";
import "../test-helper.js";
import { IntegrationHelpers } from "../../lib/test/integration-helpers.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { IntegrationTest } from "../support/http-method-compatibility.js";
import "../support/integration.js";
import { teardown } from "../support/helpers.js";

type Helpers = {
  signIn(resource: unknown, opts?: { scope?: string | null }): void;
  signOut(resourceOrScope: unknown): void;
};

class TestIntegrationsHelpersTest extends IntegrationTest {
  static {
    include(this, IntegrationHelpers);
  }
}

describe("TestIntegrationsHelpersTest", () => {
  useDeviseSchema();
  let t: TestIntegrationsHelpersTest & Helpers;

  const visit = async (path: string) => {
    await t.get(path);
    while (t.response.isRedirect) await t.followRedirectBang();
  };
  const warden = () => t.warden() as WardenProxy;

  beforeEach(async ({ task }) => {
    t = new TestIntegrationsHelpersTest(task.name) as TestIntegrationsHelpersTest & Helpers;
    await t.beforeSetup();
  });

  afterEach(async () => {
    await teardown(t);
  });

  it("#sign_in signs in the resource directly", async () => {
    t.signIn(await t.createUser());

    await visit("/");
    expect(await warden().isAuthenticated("user")).toBeTruthy();
  });

  it("#sign_outs signs out in the resource directly", async () => {
    const user = await t.createUser();
    t.signIn(user);
    t.signOut(user);

    await visit("/");
    expect(await warden().isAuthenticated("user")).toBeFalsy();
  });

  it("#sign_out does not signs out other scopes", async () => {
    t.signIn(await t.createUser());
    t.signIn(await t.createAdmin());
    t.signOut("user");

    await visit("/");

    expect(await warden().isAuthenticated("user")).toBeFalsy();
    expect(await warden().isAuthenticated("admin")).toBeTruthy();
  });
});
