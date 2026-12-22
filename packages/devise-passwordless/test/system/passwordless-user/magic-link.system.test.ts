import { beforeEach, describe, it } from "vitest";
import { camelize } from "@blazetrails/activesupport";
import { assertCss, systemSession } from "../../application-system-test-case.js";
import { PasswordlessUser } from "../../dummy/app/models/passwordless-user.js";
import { app } from "../../trails-helper.js";

describe("PasswordlessUser magic links", () => {
  const email = "foo@example.com";
  const cssClass = "passwordless_user";
  const page = systemSession();

  let user: PasswordlessUser;
  let token: string;
  beforeEach(async () => {
    user = (await PasswordlessUser.create({ email })) as PasswordlessUser;
    token = user.encodePasswordlessToken();
  });

  it("successfully logs in using magic link", async () => {
    const paramKey = PasswordlessUser.modelName.paramKey;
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
