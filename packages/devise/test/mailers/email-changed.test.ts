import "../test-helper.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActionMailer } from "@blazetrails/actionmailer";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { assertPresent, setupMailer } from "../support/assertions.js";
import { createAdmin, createUser, storeTranslations } from "../support/helpers.js";
import type { Admin } from "../trails-app/app/active-record/admin.js";
import type { User } from "../trails-app/app/active-record/user.js";
import "../trails-app/app/mailers/users/mailer.js";
import "../trails-app/app/mailers/users/from-proc-mailer.js";
import "../trails-app/app/mailers/users/reply-to-mailer.js";

type Message = (typeof ActionMailer.Base.deliveries)[number];

describe("EmailChangedTest", () => {
  useDeviseSchema();

  let _user: User | undefined;
  let _mail: Message | undefined;
  let originalUserEmail: string | null;

  const user = async (): Promise<User> => {
    if (_user === undefined) {
      const u = await createUser();
      originalUserEmail = u.email;
      await u.updateBang({ email: "new-email@example.com" });
      _user = u;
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
    Devise.sendEmailChangedNotification = true;
  });

  afterEach(() => {
    Devise.mailer = "Devise::Mailer";
    Devise.mailerSender = "please-change-me@config-initializers-devise.com";
    Devise.sendEmailChangedNotification = false;
  });

  it("email sent after changing the user email", async () => {
    expect(await mail()).not.toBeNull();
  });

  it("content type should be set to html", async () => {
    expect(String((await mail()).contentType())).toContain("text/html");
  });

  it("send email changed to the original user email", async () => {
    await mail();
    expect(Array.from((await mail()).to() as string[])).toEqual([originalUserEmail]);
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

  it("set up reply to as different if set in defaults", async () => {
    Devise.mailer = "Users::ReplyToMailer";
    expect(Array.from((await mail()).from() as string[])).toEqual(["custom@example.com"]);
    expect(Array.from((await mail()).replyTo() as string[])).toEqual([
      "custom_reply_to@example.com",
    ]);
  });

  it("set up subject from I18n", async () => {
    await storeTranslations(
      "en",
      { devise: { mailer: { "email-changed": { subject: "Email Has Changed" } } } },
      async () => {
        expect((await mail()).subject()).toEqual("Email Has Changed");
      },
    );
  });

  it("subject namespaced by model", async () => {
    await storeTranslations(
      "en",
      { devise: { mailer: { "email-changed": { user_subject: "User Email Has Changed" } } } },
      async () => {
        expect((await mail()).subject()).toEqual("User Email Has Changed");
      },
    );
  });

  it("body should have user info", async () => {
    const body = String((await mail()).body().encoded());
    expect(body).toMatch(`Hello ${originalUserEmail}`);
    expect(body).toMatch(`has been changed to ${(await user()).email}`);
  });
});

describe("EmailChangedReconfirmationTest", () => {
  useDeviseSchema();

  let _admin: Admin | undefined;
  let _mail: Message | undefined;
  let originalAdminEmail: string | null;

  const admin = async (): Promise<Admin> => {
    if (_admin === undefined) {
      const u = await createAdmin();
      originalAdminEmail = u.email;
      await u.updateBang({ email: "new-email@example.com" });
      _admin = u;
    }
    return _admin;
  };

  const mail = async (): Promise<Message> => {
    if (_mail === undefined) {
      await admin();
      _mail = ActionMailer.Base.deliveries.at(-2)!;
    }
    return _mail;
  };

  beforeEach(() => {
    _admin = undefined;
    _mail = undefined;
    setupMailer();
    Devise.mailer = "Devise::Mailer";
    Devise.mailerSender = "test@example.com";
    Devise.sendEmailChangedNotification = true;
  });

  afterEach(() => {
    Devise.mailer = "Devise::Mailer";
    Devise.mailerSender = "please-change-me@config-initializers-devise.com";
    Devise.sendEmailChangedNotification = false;
  });

  it("send email changed to the original user email", async () => {
    await mail();
    expect(Array.from((await mail()).to() as string[])).toEqual([originalAdminEmail]);
  });

  it("body should have unconfirmed user info", async () => {
    const body = String((await mail()).body().encoded());
    expect(body).toMatch((await admin()).email!);
    expect(body).toMatch(`is being changed to ${(await admin()).unconfirmed_email}`);
  });
});
