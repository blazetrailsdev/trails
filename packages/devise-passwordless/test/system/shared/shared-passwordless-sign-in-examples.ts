import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18n } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import {
  assertCss,
  assertText,
  magicLinkIn,
  mailTo,
  type Session,
} from "../../application-system-test-case.js";

export function passwordlessResourceSharedSignInExamples(
  page: Session,
  {
    signInPath,
    email,
    cssClass,
    createUser,
    user,
    yamlGlobal,
    yamlScoped,
  }: {
    signInPath: string;
    email: string;
    cssClass: string;
    createUser: () => Promise<void>;
    user: () => { email: string };
    yamlGlobal: Record<string, unknown>;
    yamlScoped: Record<string, unknown>;
  },
): void {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("paranoid mode enabled (default)", () => {
    const loginMessage =
      "If your account exists, you will receive an email with a login link. Please follow the link to log in to your account.";

    beforeEach(() => {
      vi.spyOn(Devise, "paranoid", "get").mockReturnValue(true);
    });

    describe("non-existent user", () => {
      it("displays an ambiguous message if user's email not in system", async () => {
        await page.visit(signInPath);

        expect(page.statusCode).toBe(200);
        await assertCss(page, "h2", { text: "Log in" });

        await page.fillIn("Email", { with: email });
        await page.clickButton("Log in");

        await assertCss(page, "h2", { text: "Sign-in status" });
        await assertCss(page, "p.notice", { text: loginMessage });
      }, 60_000);

      describe("custom i18n", () => {
        const expectedMessage = "Custom paranoid message";

        afterEach(async () => {
          await I18n.backend().reloadBang();
        });

        describe("using global i18n options", () => {
          beforeEach(() => {
            I18n.backend().storeTranslations("en", yamlGlobal);
          });

          it("uses the correct i18n messages", async () => {
            await page.visit(signInPath);

            expect(page.statusCode).toBe(200);
            await assertCss(page, "h2", { text: "Log in" });

            await page.fillIn("Email", { with: email });
            await page.clickButton("Log in");

            await assertCss(page, "h2", { text: "Sign-in status" });
            await assertCss(page, "p.notice", { text: expectedMessage });
          }, 60_000);
        });

        describe("using scoped i18n options", () => {
          beforeEach(() => {
            I18n.backend().storeTranslations("en", yamlScoped);
          });

          it("uses the correct i18n messages", async () => {
            await page.visit(signInPath);

            expect(page.statusCode).toBe(200);
            await assertCss(page, "h2", { text: "Log in" });

            await page.fillIn("Email", { with: email });
            await page.clickButton("Log in");

            await assertCss(page, "h2", { text: "Sign-in status" });
            await assertCss(page, "p.notice", { text: expectedMessage });
          }, 60_000);
        });
      });
    });

    describe("an existing user", () => {
      beforeEach(createUser);
      const magicLinkMessage = "Here's your magic login link ✨";

      it("sends magic link and successfully logs in when visiting magic link", async () => {
        await page.visit(signInPath);

        expect(page.statusCode).toBe(200);
        await assertCss(page, "h2", { text: "Log in" });

        await page.fillIn("Email", { with: user().email });
        await page.clickButton("Log in");

        await assertText(page, loginMessage);

        const mail = mailTo(email);
        expect(mail.subject()).toBe(magicLinkMessage);

        await page.visit(magicLinkIn(mail));

        await assertCss(page, "h2", { text: "Sign-in status" });
        await assertCss(page, `p.${cssClass} span.email`, { text: user().email });
      }, 60_000);

      describe("custom i18n", () => {
        const loginMessage = "Custom paranoid message";
        const magicLinkMessage = "Custom magic link message";

        afterEach(async () => {
          await I18n.backend().reloadBang();
        });

        describe("using global i18n options", () => {
          beforeEach(() => {
            I18n.backend().storeTranslations("en", yamlGlobal);
          });

          it("uses the correct i18n messages", async () => {
            await page.visit(signInPath);

            expect(page.statusCode).toBe(200);
            await assertCss(page, "h2", { text: "Log in" });

            await page.fillIn("Email", { with: user().email });
            await page.clickButton("Log in");

            await assertText(page, loginMessage);

            const mail = mailTo(email);
            expect(mail.subject()).toBe(magicLinkMessage);
          }, 60_000);
        });

        describe("using scoped i18n options", () => {
          beforeEach(() => {
            I18n.backend().storeTranslations("en", yamlScoped);
          });

          it("uses the correct i18n messages", async () => {
            await page.visit(signInPath);

            expect(page.statusCode).toBe(200);
            await assertCss(page, "h2", { text: "Log in" });

            await page.fillIn("Email", { with: user().email });
            await page.clickButton("Log in");

            await assertText(page, loginMessage);

            const mail = mailTo(email);
            expect(mail.subject()).toBe(magicLinkMessage);
          }, 60_000);
        });
      });
    });
  });

  describe("paranoid mode disabled", () => {
    beforeEach(() => {
      vi.spyOn(Devise, "paranoid", "get").mockReturnValue(false);
    });

    describe("non-existent user", () => {
      const loginMessage = "Could not find a user for that email address";

      it("displays error message if user's email not in system", async () => {
        await page.visit(signInPath);

        expect(page.statusCode).toBe(200);
        await assertCss(page, "h2", { text: "Log in" });

        await page.fillIn("Email", { with: email });
        await page.clickButton("Log in");

        await assertCss(page, "h2", { text: "Log in" });
        await assertCss(page, "p.alert", { text: loginMessage });
      }, 60_000);

      describe("custom i18n", () => {
        const expectedMessage = "Custom not found in database message";

        afterEach(async () => {
          await I18n.backend().reloadBang();
        });

        describe("using global i18n options", () => {
          beforeEach(() => {
            I18n.backend().storeTranslations("en", yamlGlobal);
          });

          it("uses the correct i18n messages", async () => {
            await page.visit(signInPath);

            expect(page.statusCode).toBe(200);
            await assertCss(page, "h2", { text: "Log in" });

            await page.fillIn("Email", { with: email });
            await page.clickButton("Log in");

            await assertCss(page, "h2", { text: "Log in" });
            await assertCss(page, "p.alert", { text: expectedMessage });
          }, 60_000);
        });

        describe("using scoped i18n options", () => {
          beforeEach(() => {
            I18n.backend().storeTranslations("en", yamlScoped);
          });

          it("uses the correct i18n messages", async () => {
            await page.visit(signInPath);

            expect(page.statusCode).toBe(200);
            await assertCss(page, "h2", { text: "Log in" });

            await page.fillIn("Email", { with: email });
            await page.clickButton("Log in");

            await assertCss(page, "h2", { text: "Log in" });
            await assertCss(page, "p.alert", { text: expectedMessage });
          }, 60_000);
        });
      });
    });

    describe("an existing user", () => {
      beforeEach(createUser);
      const loginMessage =
        "A login link has been sent to your email address. Please follow the link to log in to your account.";
      const magicLinkMessage = "Here's your magic login link ✨";

      it("sends magic link and successfully logs in when visiting magic link", async () => {
        await page.visit(signInPath);

        expect(page.statusCode).toBe(200);
        await assertCss(page, "h2", { text: "Log in" });

        await page.fillIn("Email", { with: user().email });
        await page.clickButton("Log in");

        await assertText(page, loginMessage);

        const mail = mailTo(email);
        expect(mail.subject()).toBe(magicLinkMessage);

        await page.visit(magicLinkIn(mail));

        await assertCss(page, "h2", { text: "Sign-in status" });
        await assertCss(page, `p.${cssClass} span.email`, { text: user().email });
      }, 60_000);

      describe("custom i18n", () => {
        const loginMessage = "Custom magic link sent message";
        const magicLinkMessage = "Custom magic link message";

        afterEach(async () => {
          await I18n.backend().reloadBang();
        });

        describe("using global i18n options", () => {
          beforeEach(() => {
            I18n.backend().storeTranslations("en", yamlGlobal);
          });

          it("uses the correct i18n messages", async () => {
            await page.visit(signInPath);

            expect(page.statusCode).toBe(200);
            await assertCss(page, "h2", { text: "Log in" });

            await page.fillIn("Email", { with: user().email });
            await page.clickButton("Log in");

            await assertText(page, loginMessage);

            const mail = mailTo(email);
            expect(mail.subject()).toBe(magicLinkMessage);
          }, 60_000);
        });

        describe("using scoped i18n options", () => {
          beforeEach(() => {
            I18n.backend().storeTranslations("en", yamlScoped);
          });

          it("uses the correct i18n messages", async () => {
            await page.visit(signInPath);

            expect(page.statusCode).toBe(200);
            await assertCss(page, "h2", { text: "Log in" });

            await page.fillIn("Email", { with: user().email });
            await page.clickButton("Log in");

            await assertText(page, loginMessage);

            const mail = mailTo(email);
            expect(mail.subject()).toBe(magicLinkMessage);
          }, 60_000);
        });
      });
    });
  });
}
