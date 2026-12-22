import { beforeEach, describe, it } from "vitest";
import { camelize } from "@blazetrails/activesupport";
import { assertCss, systemSession } from "../../application-system-test-case.js";
import { PasswordlessConfirmableUser } from "../../dummy/app/models/passwordless-confirmable-user.js";
import { app } from "../../trails-helper.js";

describe("PasswordlessConfirmableUser magic links", () => {
  const email = "foo@example.com";
  const cssClass = "passwordless_confirmable_user";
  const page = systemSession();

  let user: PasswordlessConfirmableUser;
  let token: string;
  beforeEach(async () => {
    user = new PasswordlessConfirmableUser({ email });
    user.skipConfirmationBang();
    user.skipConfirmationNotificationBang();
    await user.saveBang();
    token = user.encodePasswordlessToken();
  });

  it("successfully logs in using magic link", async () => {
    const paramKey = PasswordlessConfirmableUser.modelName.paramKey;
    const urlHelpers = app.routes().urlHelpers() as unknown as Record<
      string,
      (params: object) => string
    >;
    await page.visit(
      urlHelpers[`${camelize(paramKey, "lower")}MagicLinkPath`]({
        [paramKey]: { email: user.email, token: token, rememberMe: false },
      }),
    );

    await assertCss(page, "h2", { text: "Sign-in status" });
    await assertCss(page, `p.${cssClass} span.email`, { text: user.email });
  }, 60_000);
});
