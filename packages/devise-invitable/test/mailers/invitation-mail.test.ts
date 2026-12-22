import "../test-helper.js";
import { ActionMailer } from "@blazetrails/actionmailer";
import { I18n, urlEncode } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Devise } from "../../lib/index.js";
import { setupMailer, storeTranslations } from "../model-tests-helper.js";
import { useTransactionalTests } from "../orm/active-record.js";
import { Current, User } from "../trails-app/app/models/user.js";

type Message = (typeof ActionMailer.Base.deliveries)[number];

describe("InvitationMailTest", () => {
  useTransactionalTests();

  let _user: User | undefined;
  let _mail: Message | undefined;

  beforeEach(() => {
    _user = undefined;
    _mail = undefined;
    setupMailer();
    Devise.mailerSender = "test@example.com";
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Devise.mailer = "Devise::Mailer";
  });

  const user = async (): Promise<User> =>
    (_user ??= await User.inviteBang({ email: "valid@email.com" }));

  const mail = async (): Promise<Message> => {
    if (_mail === undefined) {
      await user();
      _mail = ActionMailer.Base.deliveries.at(-1)!;
    }
    return _mail;
  };

  const htmlBody = async () => String((await mail()).htmlPart()!.body().decoded());
  const textBody = async () => String((await mail()).textPart()!.body().decoded());

  it("email sent after reseting the user password", async () => {
    expect(await mail()).not.toBeNull();
  });

  it("content type should be set to multipart", async () => {
    expect((await mail()).contentType()).toMatch(
      /^multipart\/alternative; boundary="[^"]+"; charset=UTF-8/,
    );
  });

  it("send invitation to the user email", async () => {
    expect(Array.from((await mail()).to() as string[])).toEqual([(await user()).email]);
  });

  it("setup sender from configuration", async () => {
    expect(Array.from((await mail()).from() as string[])).toEqual(["test@example.com"]);
  });

  it("setup subject from I18n", async () => {
    await storeTranslations(
      "en",
      {
        devise: { mailer: { "invitation-instructions": { subject: "Localized Invitation" } } },
      },
      async () => {
        expect((await mail()).subject()).toEqual("Localized Invitation");
      },
    );
  });

  it("subject namespaced by model", async () => {
    await storeTranslations(
      "en",
      {
        devise: { mailer: { "invitation-instructions": { user_subject: "User Invitation" } } },
      },
      async () => {
        expect((await mail()).subject()).toEqual("User Invitation");
      },
    );
  });

  it("body should have user info", async () => {
    const { email } = await user();
    expect(await htmlBody()).toMatch(new RegExp(email!));
    expect(await textBody()).toMatch(new RegExp(email!));
  });

  it("body should have link to confirm the account", async () => {
    await mail();
    const host = ActionMailer.Base.defaultUrlOptions.host as string;
    const token = regexpEscape(urlEncode(Current.token));
    const url = `http://${host}/users/invitation/accept\\?invitationToken=${token}`;
    expect(await htmlBody()).toMatch(new RegExp(`<a href="${url}">`));
    expect(await textBody()).toMatch(new RegExp(url));
  });

  it("body should have link to confirm the account on resend", async () => {
    const { id } = await user();
    await ((await User.find(id)) as User).inviteBang();
    const host = ActionMailer.Base.defaultUrlOptions.host as string;
    const token = regexpEscape(urlEncode(Current.token));
    const url = `http://${host}/users/invitation/accept\\?invitationToken=${token}`;
    expect(await htmlBody()).toMatch(new RegExp(`<a href="${url}">`));
    expect(await textBody()).toMatch(new RegExp(url));
  });

  it("body should have invitation due date when it exists", async () => {
    vi.spyOn(User, "inviteFor", "get").mockReturnValue(5);

    await user();
    const dueDate = I18n.l((await (await user()).invitationDueAt())!, {
      format: ":devise.mailer.invitation-instructions.accept_until_format",
    }) as string;
    expect(await htmlBody()).toMatch(new RegExp(dueDate));
    expect(await textBody()).toMatch(new RegExp(dueDate));
  });

  it("options are passed to the delivery method", async () => {
    class CustomMailer extends (Devise.Mailer as unknown as typeof ActionMailer.Base) {
      static invitationInstructions(
        _record: unknown,
        _name: unknown,
        options: Record<string, unknown> = {},
      ): CustomMailer {
        if (!(options.invitedAt instanceof Time)) throw new Error("Options not as expected");
        return new this();
      }

      deliver(): void {}
      deliverNow(): void {}
    }
    constSet(TopLevel, "CustomMailer", CustomMailer);
    Devise.mailer = "CustomMailer";

    await expect(
      User.inviteBang({ email: "valid@email.com" }, null, { invitedAt: Time.now() }),
    ).resolves.not.toThrow();
  });
});
