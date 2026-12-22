import { describe, expect, it } from "vitest";
import { ActionMailer } from "@blazetrails/actionmailer";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { assertCss, assertText, systemSession } from "../../application-system-test-case.js";
import { PasswordlessUser } from "../../dummy/app/models/passwordless-user.js";

describe("PasswordlessUser registration", () => {
  const page = systemSession();

  it("handles registration using only email", async () => {
    const email = "foo@example.com";

    await page.visit("/passwordless_users/sign-up");

    expect(page.statusCode).toBe(200);
    await assertCss(page, "h2", { text: "Sign up" });

    await page.fillIn("Email", { with: email });
    await assertDifference(
      async () => (await PasswordlessUser.count()) as number,
      () => page.clickButton("Sign up"),
    );

    expect(ActionMailer.Base.deliveries).toBeEmpty();

    await assertCss(page, "h2", { text: "Sign-in status" });
    await assertCss(page, "p.passwordless_user span.email", { text: email });
    await assertText(page, "Welcome! You have signed up successfully.");
  }, 60_000);
});
