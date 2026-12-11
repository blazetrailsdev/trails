import "../test-helper.js";
import { describe, expect, it } from "vitest";
import type { MessageDelivery } from "@blazetrails/actionmailer";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel, rbObjIvarSet } from "@blazetrails/ruby-compat/object";
import { Mailer as DeviseMailer } from "../../lib/app/mailers/devise/mailer.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { createUser } from "../support/helpers.js";

type Mailer<T> = T & Record<string, (...args: unknown[]) => MessageDelivery>;

const MailerTest = constSet(TopLevel, "MailerTest", { name: "MailerTest" }) as object;

describe("MailerTest", () => {
  useDeviseSchema();

  it("pass given block to #mail call", async () => {
    class TestMailer extends DeviseMailer {
      static {
        constSet(MailerTest, "TestMailer", this);
      }

      override confirmationInstructions(record: object, token: unknown, opts = {}) {
        rbObjIvarSet(this, "@token", token);
        return this.deviseMail(record, "confirmationInstructions", opts, (format: unknown) =>
          (format as { html(options: Record<string, unknown>): unknown }).html({
            contentTransferEncoding: "7bit",
          }),
        );
      }
    }

    const mail = await (TestMailer as Mailer<typeof TestMailer>)
      .confirmationInstructions(await createUser(), "confirmation-token")
      .message();

    expect(mail.contentTransferEncoding(), "7bit").toBeTruthy();
  });

  it("default values defined as proc with different arity are handled correctly", async () => {
    class TestMailerWithDefault extends DeviseMailer {
      static {
        constSet(MailerTest, "TestMailerWithDefault", this);
        this.default({
          from: function (this: TestMailerWithDefault) {
            return this.computedFrom();
          },
        });
        this.default({
          replyTo: function (this: TestMailerWithDefault, _: unknown) {
            return this.computedReplyTo();
          },
        });
      }

      override confirmationInstructions(record: object, token: unknown, opts = {}) {
        rbObjIvarSet(this, "@token", token);
        return this.deviseMail(record, "confirmationInstructions", opts);
      }

      /** @internal */
      computedFrom() {
        return "from@example.com";
      }

      /** @internal */
      computedReplyTo() {
        return "reply_to@example.com";
      }
    }

    const mail = await (TestMailerWithDefault as Mailer<typeof TestMailerWithDefault>)
      .confirmationInstructions(await createUser(), "confirmation-token")
      .message();
    expect(mail.from(), "from@example.com").toBeTruthy();
    expect(mail.replyTo(), "reply_to@example.com").toBeTruthy();
  });
});
