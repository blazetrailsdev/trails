import { describe, expect, it } from "vitest";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { assertCss, mailTo, systemSession } from "../../application-system-test-case.js";
import { PasswordlessConfirmableUser } from "../../dummy/app/models/passwordless-confirmable-user.js";

describe("PasswordlessConfirmableUser registration", () => {
  const page = systemSession();

  it("handles registration using only email", async () => {
    const email = "foo@example.com";

    await page.visit("/passwordless_confirmable_users/sign-up");

    expect(page.statusCode).toBe(200);
    await assertCss(page, "h2", { text: "Sign up" });

    await page.fillIn("Email", { with: email });
    await assertDifference(
      async () => (await PasswordlessConfirmableUser.count()) as number,
      () => page.clickButton("Sign up"),
    );

    const mail = mailTo(email);
    expect(mail.subject()).toBe("Confirmation instructions");
  }, 60_000);
});
