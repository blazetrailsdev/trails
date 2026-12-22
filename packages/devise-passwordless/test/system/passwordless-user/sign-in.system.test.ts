import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { systemSession } from "../../application-system-test-case.js";
import { ApplicationController } from "../../dummy/app/controllers/application-controller.js";
import { PasswordlessUser } from "../../dummy/app/models/passwordless-user.js";
import { passwordlessResourceSharedSignInExamples } from "../shared/shared-passwordless-sign-in-examples.js";

describe("PasswordlessUser sign in", () => {
  const email = "foo@example.com";
  const page = systemSession();

  let user: PasswordlessUser;
  const createUser = async (): Promise<void> => {
    user = (await PasswordlessUser.create({ email })) as PasswordlessUser;
  };

  describe("shared examples", () => {
    const signInPath = "/passwordless_users/sign-in";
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
          passwordless_user: {
            magic_link_sent: "Custom magic link sent message",
            magic_link_sent_paranoid: "Custom paranoid message",
            not_found_in_database: "Custom not found in database message",
          },
          passwordless_confirmable_user: {
            magic_link_sent: "YYY",
            magic_link_sent_paranoid: "YYY",
          },
          magic_link_sent: "XXX",
          magic_link_sent_paranoid: "XXX",
        },
        mailer: {
          "magic-link": {
            passwordless_user_subject: "Custom magic link message",
            passwordless_confirmable_user_subject: "YYY",
            subject: "XXX",
          },
        },
      },
    };

    passwordlessResourceSharedSignInExamples(page, {
      signInPath,
      email,
      cssClass: "passwordless_user",
      createUser,
      user: () => user,
      yamlGlobal,
      yamlScoped,
    });
  });

  describe("custom sessions controller", () => {
    const signInPath = "/test_custom_controllers/passwordless_users/sign-in";
    beforeEach(createUser);

    it("uses a custom sessions controller", async () => {
      await page.visit(signInPath);

      await page.fillIn("Email", { with: email });
      await page.clickButton("Log in");

      await expect.poll(() => page.currentPath).toBe("/test_custom_controllers/foo");
      expect(await page.body()).toBe("foo");
    }, 60_000);
  });

  describe("custom magic links controller", () => {
    const magicLinkPath = "/test_custom_controllers/passwordless_users/magic-link";

    it("uses a custom magic links controller", async () => {
      await page.visit(magicLinkPath);

      await expect.poll(() => page.currentPath).toBe("/test_custom_controllers/bar");
      expect(await page.body()).toBe("bar");
    }, 60_000);
  });

  describe("customizing after_magic_link_sent_path_for", () => {
    beforeEach(createUser);

    describe("defining a after_magic_link_sent_path_for helper on ApplicationController", () => {
      const signInPath = "/passwordless_users/sign-in";

      beforeEach(() => {
        vi.spyOn(ApplicationController.prototype, "afterMagicLinkSentPathFor").mockReturnValue(
          "/custom_after_magic_link_sent",
        );
      });

      afterEach(() => {
        expect(ApplicationController.prototype.afterMagicLinkSentPathFor).toHaveBeenCalledOnce();
        vi.restoreAllMocks();
      });

      it("uses the after_magic_link_sent_path_for", async () => {
        await page.visit(signInPath);

        await page.fillIn("Email", { with: email });
        await page.clickButton("Log in");

        await expect.poll(() => page.currentPath).toBe("/custom_after_magic_link_sent");
        expect(await page.body()).toBe("custom_after_magic_link_sent");
      }, 60_000);
    });

    describe("defining a after_magic_link_sent_path_for helper on the SessionsController", () => {
      const signInPath = "/test_custom_after_magic_link_sent_redirect/passwordless_users/sign-in";

      it("uses the after_magic_link_sent_path_for", async () => {
        await page.visit(signInPath);

        await page.fillIn("Email", { with: email });
        await page.clickButton("Log in");

        await expect
          .poll(() => page.currentPath)
          .toBe("/test_custom_after_magic_link_sent_redirect/baz");
        expect(await page.body()).toBe("baz");
      }, 60_000);
    });
  });
});
