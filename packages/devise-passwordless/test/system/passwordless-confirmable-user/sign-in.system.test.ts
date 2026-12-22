import { beforeEach, describe, expect, it } from "vitest";
import {
  assertCss,
  assertText,
  magicLinkIn,
  mailTo,
  systemSession,
} from "../../application-system-test-case.js";
import { PasswordlessConfirmableUser } from "../../dummy/app/models/passwordless-confirmable-user.js";
import { passwordlessResourceSharedSignInExamples } from "../shared/shared-passwordless-sign-in-examples.js";

describe("PasswordlessConfirmableUser sign in", () => {
  const email = "foo@example.com";
  const signInPath = "/passwordless_confirmable_users/sign-in";
  const cssClass = "passwordless_confirmable_user";
  const page = systemSession();

  let user: PasswordlessConfirmableUser;
  const unconfirmedUser = async (): Promise<void> => {
    user = new PasswordlessConfirmableUser({ email });
    user.skipConfirmationNotificationBang();
    await user.saveBang();
  };
  const confirmedUser = async (): Promise<void> => {
    user = new PasswordlessConfirmableUser({ email });
    user.skipConfirmationBang();
    user.skipConfirmationNotificationBang();
    await user.saveBang();
  };

  describe("a confirmed user", () => {
    const createUser = confirmedUser;
    const yamlGlobal = {
      devise: {
        passwordless: {
          magic_link_sent: "Custom magic link sent message",
          magic_link_sent_paranoid: "Custom paranoid message",
          not_found_in_database: "Custom not found in database message",
        },
        mailer: { "magic-link": { subject: "Custom magic link message" } },
      },
    };
    const yamlScoped = {
      devise: {
        passwordless: {
          passwordless_user: { magic_link_sent: "YYY" },
          passwordless_confirmable_user: {
            magic_link_sent: "Custom magic link sent message",
            magic_link_sent_paranoid: "Custom paranoid message",
            not_found_in_database: "Custom not found in database message",
          },
          magic_link_sent: "XXX",
        },
        mailer: {
          "magic-link": {
            passwordless_user_subject: "YYY",
            passwordless_confirmable_user_subject: "Custom magic link message",
            subject: "XXX",
          },
        },
      },
    };

    passwordlessResourceSharedSignInExamples(page, {
      signInPath,
      email,
      cssClass,
      createUser,
      user: () => user,
      yamlGlobal,
      yamlScoped,
    });
  });

  describe("an unconfirmed user", () => {
    beforeEach(unconfirmedUser);

    it("sends magic link, but fails log in when visiting magic link", async () => {
      await page.visit(signInPath);

      expect(page.statusCode).toBe(200);
      await assertCss(page, "h2", { text: "Log in" });

      await page.fillIn("Email", { with: user.email });
      await page.clickButton("Log in");

      const mail = mailTo(email);
      expect(mail.subject()).toBe("Here's your magic login link ✨");

      await page.visit(magicLinkIn(mail));

      await assertCss(page, "h2", { text: "Log in" });
      await assertText(page, "You have to confirm your email address before continuing.");

      await page.visit("/");
      await assertCss(page, `p.${cssClass}`, { text: "(not signed in)" });
    }, 60_000);
  });
});
