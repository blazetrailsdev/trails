import { beforeEach, describe, expect, it } from "vitest";
import { assertCss, systemSession } from "../../application-system-test-case.js";
import { PasswordUser } from "../../dummy/app/models/password-user.js";

describe("PasswordUser sign in", () => {
  const email = "foo@example.com";
  const password = "foobar123";
  const signInPath = "/password_users/sign-in";
  const page = systemSession();

  let user: PasswordUser;
  beforeEach(async () => {
    user = (await PasswordUser.create({ email, password })) as PasswordUser;
  });

  it("successfully logs in password user using password", async () => {
    await page.visit(signInPath);

    expect(page.statusCode).toBe(200);
    await assertCss(page, "h2", { text: "Log in" });

    await page.fillIn("Email", { with: user.email });
    await page.fillIn("Password", { with: password });
    await page.clickButton("Log in");

    await assertCss(page, "h2", { text: "Sign-in status" });
    await assertCss(page, "p.password_user span.email", { text: user.email });
  }, 60_000);
});
