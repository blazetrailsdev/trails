import "../test-helper.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActionMailer } from "@blazetrails/actionmailer";
import { Devise } from "../../lib/index.js";
import type { TokenGenerator } from "../../lib/token-generator.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { assertPresent, setupMailer } from "../support/assertions.js";
import { createUser, storeTranslations, swap } from "../support/helpers.js";
import type { User } from "../trails-app/app/active-record/user.js";
import "../trails-app/app/mailers/users/mailer.js";
import "../trails-app/app/mailers/users/from-proc-mailer.js";
import "../trails-app/app/mailers/users/reply-to-mailer.js";

type Message = (typeof ActionMailer.Base.deliveries)[number];

describe("ResetPasswordInstructionsTest", () => {
  useDeviseSchema();

  let _user: User | undefined;
  let _mail: Message | undefined;

  const user = async (): Promise<User> => {
    if (_user === undefined) {
      const user = await createUser();
      await user.sendResetPasswordInstructions();
      _user = user;
    }
    return _user;
  };

  const mail = async (): Promise<Message> => {
    if (_mail === undefined) {
      await user();
      _mail = ActionMailer.Base.deliveries.at(-1)!;
    }
    return _mail;
  };

  beforeEach(() => {
    _user = undefined;
    _mail = undefined;
    setupMailer();
    Devise.mailer = "Devise::Mailer";
    Devise.mailerSender = "test@example.com";
  });

  afterEach(() => {
    Devise.mailer = "Devise::Mailer";
    Devise.mailerSender = "please-change-me@config-initializers-devise.com";
  });

  it("email sent after resetting the user password", async () => {
    expect(await mail()).not.toBeNull();
  });

  it("content type should be set to html", async () => {
    expect(String((await mail()).contentType())).toContain("text/html");
  });

  it("send confirmation instructions to the user email", async () => {
    expect(Array.from((await mail()).to() as string[])).toEqual([(await user()).email]);
  });

  it("set up sender from configuration", async () => {
    expect(Array.from((await mail()).from() as string[])).toEqual(["test@example.com"]);
  });

  it("set up sender from custom mailer defaults", async () => {
    Devise.mailer = "Users::Mailer";
    expect(Array.from((await mail()).from() as string[])).toEqual(["custom@example.com"]);
  });

  it("set up sender from custom mailer defaults with proc", async () => {
    Devise.mailer = "Users::FromProcMailer";
    expect(Array.from((await mail()).from() as string[])).toEqual(["custom@example.com"]);
  });

  it("custom mailer renders parent mailer template", async () => {
    Devise.mailer = "Users::Mailer";
    assertPresent((await mail()).body().encoded());
  });

  it("set up reply to as copy from sender", async () => {
    expect(Array.from((await mail()).replyTo() as string[])).toEqual(["test@example.com"]);
  });

  it("set up subject from I18n", async () => {
    await storeTranslations(
      "en",
      { devise: { mailer: { "reset-password-instructions": { subject: "Reset instructions" } } } },
      async () => {
        expect((await mail()).subject()).toEqual("Reset instructions");
      },
    );
  });

  it("subject namespaced by model", async () => {
    await storeTranslations(
      "en",
      {
        devise: {
          mailer: { "reset-password-instructions": { user_subject: "User Reset Instructions" } },
        },
      },
      async () => {
        expect((await mail()).subject()).toEqual("User Reset Instructions");
      },
    );
  });

  it("body should have user info", async () => {
    expect((await mail()).body().encoded()).toMatch((await user()).email!);
  });

  it("body should have link to confirm the account", async () => {
    const { host, port } = ActionMailer.Base.defaultUrlOptions as { host: string; port: number };

    const match = new RegExp(
      `<a href="http://${host}:${port}/users/password/edit\\?reset_password_token=([^"]+)">`,
    ).exec(String((await mail()).body().encoded()));
    expect(match, "expected reset password url regex to match").not.toBeNull();
    expect((await user()).reset_password_token).toEqual(
      (Devise.tokenGenerator as TokenGenerator).digest(
        (await user()).constructor,
        "reset_password_token",
        match![1],
      ),
    );
  });

  it("mailer sender accepts a proc", async () => {
    await swap(Devise, { mailerSender: () => "another@example.com" }, async () => {
      expect(Array.from((await mail()).from() as string[])).toEqual(["another@example.com"]);
    });
  });
});
