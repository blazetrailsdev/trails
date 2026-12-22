import { describe, expect, it } from "vitest";
import { ActionMailer } from "@blazetrails/actionmailer";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { assertCss, assertText, systemSession } from "../../application-system-test-case.js";
import { CombinedUser } from "../../dummy/app/models/combined-user.js";

describe("CombinedUser registration", () => {
  const page = systemSession();

  it("handles registration email and password", async () => {
    const email = "foo@example.com";
    const password = "foobar123";

    await page.visit("/combined_users/sign-up");

    expect(page.statusCode).toBe(200);
    await assertCss(page, "h2", { text: "Sign up" });

    await page.fillIn("Email", { with: email });
    await page.fillIn("Password", { with: password });
    await page.fillIn("Password confirmation", { with: password });
    await assertDifference(
      async () => (await CombinedUser.count()) as number,
      () => page.clickButton("Sign up"),
    );

    expect(ActionMailer.Base.deliveries).toBeEmpty();

    await assertCss(page, "h2", { text: "Sign-in status" });
    await assertCss(page, "p.combined_user span.email", { text: email });
    await assertText(page, "Welcome! You have signed up successfully.");
  }, 60_000);
});
