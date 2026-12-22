import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18n } from "@blazetrails/activesupport";
import {
  assertCss,
  assertText,
  magicLinkIn,
  mailTo,
  systemSession,
} from "../../application-system-test-case.js";
import { CombinedUser } from "../../dummy/app/models/combined-user.js";
import { passwordlessResourceSharedSignInExamples } from "../shared/shared-passwordless-sign-in-examples.js";

describe("CombinedUser sign in", () => {
  const email = "foo@example.com";
  const password = "foobar123";
  const page = systemSession();

  let user: CombinedUser;
  const createUser = async (): Promise<void> => {
    user = (await CombinedUser.create({ email, password })) as CombinedUser;
  };

  describe("signing in with password", () => {
    const signInPath = "/combined_users/sign-in";
    beforeEach(createUser);

    it("successfully logs in combined user using password", async () => {
      await page.visit(signInPath);

      expect(page.statusCode).toBe(200);
      await assertCss(page, "h2", { text: "Log in" });

      await page.fillIn("Email", { with: user.email });
      await page.fillIn("Password", { with: password });
      await page.clickButton("Log in");

      await assertCss(page, "h2", { text: "Sign-in status" });
      await assertCss(page, "p.combined_user span.email", { text: user.email });
    }, 60_000);

    describe("with magic-link authentication disabled", () => {
      beforeEach(() => {
        vi.spyOn(CombinedUser.prototype, "isActiveForMagicLinkAuthentication").mockReturnValue(
          false,
        );
      });

      afterEach(() => {
        vi.restoreAllMocks();
      });

      it("successfully logs in combined user using password even with magic-link disabled", async () => {
        await page.visit(signInPath);

        expect(page.statusCode).toBe(200);
        await assertCss(page, "h2", { text: "Log in" });

        await page.fillIn("Email", { with: user.email });
        await page.fillIn("Password", { with: password });
        await page.clickButton("Log in");

        await assertCss(page, "h2", { text: "Sign-in status" });
        await assertCss(page, "p.combined_user span.email", { text: user.email });
      }, 60_000);
    });

    describe("with password authentication disabled", () => {
      beforeEach(() => {
        vi.spyOn(CombinedUser.prototype, "isActiveForAuthentication").mockReturnValue(false);
        vi.spyOn(CombinedUser.prototype, "inactiveMessage").mockReturnValue(
          ":password_login_disabled",
        );

        I18n.backend().storeTranslations("en", {
          devise: {
            failure: {
              password_login_disabled:
                "Password logins have been disabled. Use magic links instead.",
            },
          },
        });
      });

      afterEach(async () => {
        await I18n.backend().reloadBang();
      });

      afterEach(() => {
        expect(CombinedUser.prototype.isActiveForAuthentication).toHaveBeenCalled();
        expect(CombinedUser.prototype.inactiveMessage).toHaveBeenCalled();
        vi.restoreAllMocks();
      });

      it("fails password sign-in with custom error message", async () => {
        await page.visit(signInPath);

        expect(page.statusCode).toBe(200);
        await assertCss(page, "h2", { text: "Log in" });

        await page.fillIn("Email", { with: user.email });
        await page.fillIn("Password", { with: password });
        await page.clickButton("Log in");

        await assertCss(page, "h2", { text: "Log in" });
        await assertCss(page, "p.alert", {
          text: "Password logins have been disabled. Use magic links instead.",
        });
      }, 60_000);
    });
  });

  describe("signing in passwordlessly (with magic links)", () => {
    const signInPath = "/passwordless/combined_users/sign-in";

    describe("shared passwordless sign-in examples", () => {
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
            passwordless_combined_user: {
              magic_link_sent: "Custom magic link sent message",
              magic_link_sent_paranoid: "Custom paranoid message",
              not_found_in_database: "Custom not found in database message",
            },
            passwordless_confirmable_user: { magic_link_sent: "YYY" },
            magic_link_sent: "XXX",
          },
          mailer: {
            "magic-link": {
              combined_user_subject: "Custom magic link message",
              passwordless_confirmable_user_subject: "YYY",
              subject: "XXX",
            },
          },
        },
      };

      passwordlessResourceSharedSignInExamples(page, {
        signInPath,
        email,
        cssClass: "combined_user",
        createUser,
        user: () => user,
        yamlGlobal,
        yamlScoped,
      });
    });

    describe("with passwordless login (magic link authentication) disabled", () => {
      beforeEach(async () => {
        await createUser();
        vi.spyOn(CombinedUser.prototype, "isActiveForMagicLinkAuthentication").mockReturnValue(
          false,
        );
      });

      afterEach(() => {
        expect(CombinedUser.prototype.isActiveForMagicLinkAuthentication).toHaveBeenCalled();
        vi.restoreAllMocks();
      });

      describe("default error message", () => {
        it("sends magic link, but visiting magic link fails sign-in with default error message", async () => {
          await page.visit(signInPath);

          expect(page.statusCode).toBe(200);
          await assertCss(page, "h2", { text: "Log in" });

          await page.fillIn("Email", { with: user.email });
          await page.clickButton("Log in");

          await assertText(
            page,
            "A login link has been sent to your email address. Please follow the link to log in to your account.",
          );

          const mail = mailTo(email);
          expect(mail.subject()).toBe("Here's your magic login link ✨");

          await page.visit(magicLinkIn(mail));

          await assertCss(page, "h2", { text: "Log in" });
          await assertCss(page, "p.alert", { text: "Invalid or expired login link." });
        }, 60_000);
      });

      describe("custom error message", () => {
        beforeEach(() => {
          vi.spyOn(CombinedUser.prototype, "magicLinkInactiveMessage").mockReturnValue(
            ":passwordless_login_disabled",
          );
        });

        afterEach(async () => {
          await I18n.backend().reloadBang();
        });

        afterEach(() => {
          expect(CombinedUser.prototype.magicLinkInactiveMessage).toHaveBeenCalled();
        });

        describe("custom unscoped error message", () => {
          beforeEach(() => {
            I18n.backend().storeTranslations("en", {
              devise: {
                failure: {
                  passwordless_login_disabled:
                    "Passwordless / magic link logins have been disabled. Use your password instead.",
                },
              },
            });
          });

          it("sends magic link, but visiting magic link fails sign-in with custom error message", async () => {
            await page.visit(signInPath);

            expect(page.statusCode).toBe(200);
            await assertCss(page, "h2", { text: "Log in" });

            await page.fillIn("Email", { with: user.email });
            await page.clickButton("Log in");

            await assertText(
              page,
              "A login link has been sent to your email address. Please follow the link to log in to your account.",
            );

            const mail = mailTo(email);
            expect(mail.subject()).toBe("Here's your magic login link ✨");

            await page.visit(magicLinkIn(mail));

            await assertCss(page, "h2", { text: "Log in" });
            await assertCss(page, "p.alert", {
              text: "Passwordless / magic link logins have been disabled. Use your password instead.",
            });
          }, 60_000);
        });

        describe("custom scoped error message", () => {
          beforeEach(() => {
            I18n.backend().storeTranslations("en", {
              devise: {
                failure: {
                  combined_user: {
                    passwordless_login_disabled:
                      "Passwordless / magic link logins have been disabled. Use your password instead.",
                  },
                },
              },
            });
          });

          it("sends magic link, but visiting magic link fails sign-in with custom error message", async () => {
            await page.visit(signInPath);

            expect(page.statusCode).toBe(200);
            await assertCss(page, "h2", { text: "Log in" });

            await page.fillIn("Email", { with: user.email });
            await page.clickButton("Log in");

            await assertText(
              page,
              "A login link has been sent to your email address. Please follow the link to log in to your account.",
            );

            const mail = mailTo(email);
            expect(mail.subject()).toBe("Here's your magic login link ✨");

            await page.visit(magicLinkIn(mail));

            await assertCss(page, "h2", { text: "Log in" });
            await assertCss(page, "p.alert", {
              text: "Passwordless / magic link logins have been disabled. Use your password instead.",
            });
          }, 60_000);
        });
      });
    });
  });
});
