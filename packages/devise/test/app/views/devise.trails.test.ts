import "../../test-helper.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActionController } from "@blazetrails/actionpack";
import { useDeviseSchema } from "../../orm/active-record.js";
import { teardown, createAdmin, createUser } from "../../support/helpers.js";
import { DeviseController } from "../../../lib/app/controllers/devise-controller.js";
import { IntegrationTest } from "../../support/http-method-compatibility.js";

class DeviseViewsTest extends IntegrationTest {}

async function page(t: DeviseViewsTest, path: string): Promise<string> {
  await t.get(path);
  expect(t.response.status).toBe(200);
  return t.htmlDocument.text()!;
}

describe("app/views/devise", () => {
  useDeviseSchema();

  let t: DeviseViewsTest;

  beforeEach(async ({ task }) => {
    t = new DeviseViewsTest(task.name);
    await t.beforeSetup();
  });

  afterEach(async () => {
    await teardown(t);
  });

  it("renders the sign in, password, confirmation and unlock forms", async () => {
    expect(await page(t, "/users/sign-in")).toContain("Log in");
    t.assertSelect("input[name='user[rememberMe]']");
    expect(await page(t, "/users/password/new")).toContain("Forgot your password?");
    expect(await page(t, "/users/confirmation/new")).toContain("Resend confirmation instructions");
    expect(await page(t, "/users/unlock/new")).toContain("Resend unlock instructions");
    expect(await page(t, "/users/password/edit?reset_password_token=abc")).toContain(
      "Change your password",
    );
    t.assertSelect("input[name='user[reset_password_token]'][value='abc']");
  });

  it("renders the account edit page for a signed in user", async () => {
    const user = await createUser();
    await user.confirm();
    await t.post("/users/sign-in", {
      params: { user: { email: user.email, password: "12345678" } },
    });
    const text = await page(t, "/users/edit");
    expect(text).toContain("Edit User");
    expect(text).toContain("Cancel my account");
    t.assertSelect("a[href='javascript:history.back()']", "Back");
  });

  it("fills the confirmation email with the pending unconfirmed email", async () => {
    const admin = await createAdmin();
    admin.unconfirmed_email = "new@test.com";
    const html = await ActionController.Base.render({
      template: "devise/mailer/email-changed",
      assigns: { resource: admin, email: admin.email },
    });
    expect(String(html)).toContain("is being changed to new@test.com.");
  });

  it("links each token email with the token under its wire param name", async () => {
    const user = await createUser();
    for (const [template, href] of [
      ["confirmation-instructions", "/users/confirmation?confirmation_token=TOK"],
      ["reset-password-instructions", "/users/password/edit?reset_password_token=TOK"],
      ["unlock-instructions", "/users/unlock?unlock_token=TOK"],
    ]) {
      const html = await DeviseController.render({
        template: `devise/mailer/${template}`,
        layout: false,
        assigns: { resource: user, email: user.email, token: "TOK" },
      });
      expect(String(html)).toContain(href);
    }
  });
});
