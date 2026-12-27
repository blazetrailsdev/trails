import type { Collector, MessageDelivery } from "@blazetrails/actionmailer";
import { describe, expect, it } from "vitest";
import "../test-helper.ts";
import { ApplicationMailer } from "../../app/mailers/application-mailer.ts";

class PlainMailer extends ApplicationMailer {
  declare static hello: () => MessageDelivery;

  async hello(): Promise<void> {
    await this.mail({ to: "kevin@example.com", subject: "Hello" }, async (format: Collector) => {
      await format.any("text", () => this.render({ plain: "Hi there", layout: "mailer" }));
      await format.any("html", () => this.render({ html: "Hi there", layout: "mailer" }));
    });
  }
}

describe("ApplicationMailer", () => {
  it("sends from the default address in the mailer layouts", async () => {
    const mail = await PlainMailer.hello().message();

    expect(Array.from(mail.from() as string[])).toEqual(["from@example.com"]);
    expect(mail.textPart()!.body().decoded()).toMatch(/^Hi there\s*$/);
    expect(mail.htmlPart()!.body().decoded()).toMatch(
      /<!DOCTYPE html>[^]*Email styles need to be inline[^]*<body>\s*Hi there\s*<\/body>/,
    );
  });
});
