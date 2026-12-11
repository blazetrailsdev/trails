import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { I18n } from "@blazetrails/activesupport";
import "../test-helper.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { IntegrationTest } from "../support/http-method-compatibility.js";

class DeviseHelperTest extends IntegrationTest {}

describe("DeviseHelperTest", () => {
  useDeviseSchema();
  let t: DeviseHelperTest;

  beforeEach(() => {
    t = new DeviseHelperTest("devise helper");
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
  });

  it("test errors.messages.not_saved with single error from i18n", async () => {
    await t.get("/users/sign-up");

    await t.post("/users", {
      params: { user: { password: "new_user123", passwordConfirmation: "new_user123" } },
    });

    expect(t.response.body).toMatch(/id="error_explanation"/);
    expect(t.response.body).toContain("Can&#39;t save the user because of 1 error");
  });

  it("test errors.messages.not_saved with multiple errors from i18n", async () => {
    await t.get("/users/sign-up");

    await t.post("/users", {
      params: {
        user: {
          email: "invalid_email",
          password: "new_user123",
          passwordConfirmation: "new_user321",
        },
      },
    });

    expect(t.response.body).toMatch(/id="error_explanation"/);
    expect(t.response.body).toContain("Can&#39;t save the user because of 2 errors");
  });
});
