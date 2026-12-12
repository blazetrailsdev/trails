import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { I18n } from "@blazetrails/activesupport";
import "../test-helper.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { IntegrationTest } from "../support/http-method-compatibility.js";
import type { RouteHelpers } from "../support/integration.js";
import "../support/integration.js";
import { teardown } from "../support/helpers.js";

class DeviseHelperTest extends IntegrationTest {}

describe("DeviseHelperTest", () => {
  useDeviseSchema();
  let t: DeviseHelperTest & RouteHelpers;

  beforeEach(async () => {
    t = new DeviseHelperTest("devise helper") as DeviseHelperTest & RouteHelpers;
    await t.beforeSetup();
    const modelLabels = { models: { user: "the user" } };
    const translations = {
      errors: {
        messages: {
          not_saved: {
            one: "Can't save %{resource} because of 1 error",
            other: "Can't save %{resource} because of %{count} errors",
          },
        },
      },
      activerecord: modelLabels,
      mongoid: modelLabels,
    };

    I18n.availableLocales();
    I18n.backend().storeTranslations("en", translations);
  });

  afterEach(async () => {
    await I18n.reloadBang();
    await teardown(t);
  });

  it("test errors.messages.not_saved with single error from i18n", async () => {
    await t.get(t.newUserRegistrationPath());

    t.findField("password").value = "new_user123";
    t.findField("password confirmation").value = "new_user123";
    await t.submitForm(t.findButton("Sign up"));

    expect(t.doc.querySelector("#error_explanation")).not.toBeNull();
    expect(t.doc.documentElement.textContent.replace(/\s+/g, " ")).toContain(
      "Can't save the user because of 1 error",
    );
  });

  it("test errors.messages.not_saved with multiple errors from i18n", async () => {
    await t.get(t.newUserRegistrationPath());

    t.findField("email").setAttribute("value", "invalid_email");
    t.findField("password").value = "new_user123";
    t.findField("password confirmation").value = "new_user321";
    await t.submitForm(t.findButton("Sign up"));

    expect(t.doc.querySelector("#error_explanation")).not.toBeNull();
    expect(t.doc.documentElement.textContent.replace(/\s+/g, " ")).toContain(
      "Can't save the user because of 2 errors",
    );
  });
});
