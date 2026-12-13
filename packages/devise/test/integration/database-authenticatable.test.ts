import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Proxy as WardenProxy } from "@blazetrails/warden";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { storeTranslations, swap, teardown } from "../support/helpers.js";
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
  vi.restoreAllMocks();
  await teardown(t);
});

describe("DatabaseAuthenticationTest", () => {
  it("sign in with email of different case should succeed when email is in the list of case insensitive keys", async () => {
    await t.createUser({ email: "Foo@Bar.com" });

    await t.signInAsUser({}, () => {
      t.findField("email").setAttribute("value", "foo@bar.com");
    });

    expect(await isAuthenticated("user")).toBeTruthy();
  });

  it("sign in with email of different case should fail when email is NOT the list of case insensitive keys", async () => {
    await swap(Devise, { caseInsensitiveKeys: [] }, async () => {
      await t.createUser({ email: "Foo@Bar.com" });

      await t.signInAsUser({}, () => {
        t.findField("email").setAttribute("value", "foo@bar.com");
      });

      expect(await isAuthenticated("user")).toBeFalsy();
    });
  });

  it("sign in with email including extra spaces should succeed when email is in the list of strip whitespace keys", async () => {
    await t.createUser({ email: " foo@bar.com " });

    await t.signInAsUser({}, () => {
      t.findField("email").setAttribute("value", "foo@bar.com");
    });

    expect(await isAuthenticated("user")).toBeTruthy();
  });

  it("sign in with email including extra spaces should fail when email is NOT the list of strip whitespace keys", async () => {
    await swap(Devise, { stripWhitespaceKeys: [] }, async () => {
      await t.createUser({ email: "foo@bar.com" });

      await t.signInAsUser({}, () => {
        t.findField("email").setAttribute("value", " foo@bar.com ");
      });

      expect(await isAuthenticated("user")).toBeFalsy();
    });
  });

  it("sign in should not authenticate if not using proper authentication keys", async () => {
    await swap(Devise, { authenticationKeys: ["username"] }, async () => {
      await t.signInAsUser();
      expect(await isAuthenticated("user")).toBeFalsy();
    });
  });

  it("sign in with invalid email should return to sign in form with error message", async () => {
    const admin = { not_found_in_database: "Invalid email address" };
    await storeTranslations("en", { devise: { failure: { admin } } }, async () => {
      await t.signInAsAdmin({}, () => {
        t.findField("email").setAttribute("value", "wrongemail@test.com");
      });

      expect(text()).toContain("Invalid email address");
      expect(await isAuthenticated("admin")).toBeFalsy();
    });
  });

  it("sign in with invalid password should return to sign in form with error message", async () => {
    await t.signInAsAdmin({}, () => {
      t.findField("password").value = "abcdef";
    });

    expect(text()).toContain("Invalid email or password");
    expect(await isAuthenticated("admin")).toBeFalsy();
  });

  it("when in paranoid mode and without a valid e-mail", async () => {
    await swap(Devise, { paranoid: true }, async () => {
      const failure = { not_found_in_database: "Not found in database" };
      await storeTranslations("en", { devise: { failure } }, async () => {
        await t.signInAsUser({}, () => {
          t.findField("email").setAttribute("value", "wrongemail@test.com");
        });

        expect(text()).not.toContain("Not found in database");
        expect(text()).toContain("Invalid email or password.");
      });
    });
  });

  it("error message is configurable by resource name", async () => {
    const admin = { invalid: "Invalid credentials" };
    await storeTranslations("en", { devise: { failure: { admin } } }, async () => {
      await t.signInAsAdmin({}, () => {
        t.findField("password").value = "abcdef";
      });

      expect(text()).toContain("Invalid credentials");
    });
  });

  it("valid sign in calls after_database_authentication callback", async () => {
    const user = await t.createUser({ email: " foo@bar.com " });

    const findForDatabaseAuthentication = vi
      .spyOn(User, "findForDatabaseAuthentication")
      .mockResolvedValue(user);
    const afterDatabaseAuthentication = vi
      .spyOn(user, "afterDatabaseAuthentication")
      .mockReturnValue(undefined);

    await t.signInAsUser({}, () => {
      t.findField("email").setAttribute("value", "foo@bar.com");
    });

    expect(findForDatabaseAuthentication).toHaveBeenCalledOnce();
    expect(afterDatabaseAuthentication).toHaveBeenCalledOnce();
  });
});
