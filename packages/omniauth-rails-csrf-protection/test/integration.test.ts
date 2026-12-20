import { ActionController } from "@blazetrails/actionpack";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "./test-helper.js";

describe("IntegrationTest", () => {
  let originalPerFormCsrfTokens: unknown;

  beforeEach(() => {
    originalPerFormCsrfTokens = ActionController.Base.config().get("perFormCsrfTokens");
    ActionController.Base.config().set("perFormCsrfTokens", true);
  });

  afterEach(() => {
    ActionController.Base.config().set("perFormCsrfTokens", originalPerFormCsrfTokens);
  });

  it("request phrase", async ({ task }) => {
    const t = new IntegrationTest(task.name);
    await t.get("/sign_in");
    const form = t.cssSelect("form").at(0)!;
    const params = Object.fromEntries(
      t
        .cssSelect(form, "input[type=hidden]")
        .map((input) => [input.get("name"), input.get("value")]),
    );
    await t.post(form.get("action") as string, { params });

    expect(t.response.body.includes("ActionController::InvalidAuthenticityToken")).toBeFalsy();

    const signIn = t.cssSelect("form").at(0)!;
    await t.get(signIn.get("action") as string, {
      params: { name: "Kagari Mimi", email: "mimi@example.com" },
    });

    expect(t.response.body.includes("Hello Kagari Mimi (mimi@example.com)!")).toBeTruthy();
  });
});
