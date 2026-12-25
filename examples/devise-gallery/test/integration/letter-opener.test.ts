import type { MessageDelivery } from "@blazetrails/actionmailer";
import { env } from "@blazetrails/ruby-compat";
import { beforeEach, describe, expect, it } from "vitest";
import { ApplicationIntegrationTest } from "../test-helper.ts";
import { clearMessages, lastMessage } from "../test-helpers/letter-opener-helper.ts";

const { ApplicationMailer } = await import("../../app/mailers/application-mailer.ts");

class PlainMailer extends ApplicationMailer {
  declare static note: (subject: string) => MessageDelivery;

  async note(subject: string): Promise<void> {
    await this.mail({ to: "a@example.com", subject, body: "See http://www.example.com/up now." });
  }
}

describe("LetterOpenerTest", () => {
  beforeEach(clearMessages);

  it("sends a message, whose link leads back to the gallery", async () => {
    const t = new ApplicationIntegrationTest("letter-opener");
    await t.post("/demo/message");
    expect(t.response.location).toBe("http://www.example.com/letter-opener");
    await t.followRedirectBang();
    expect(t.response.body).toContain("Message sent. Look for a new browser tab.");

    const message = await lastMessage();
    expect(message.subject).toBe("Hello from the Devise gallery");
    expect(message.text).toContain("In production this message would have gone to an inbox.");
    expect(message.links).toEqual(["http://www.example.com/"]);

    await t.get(message.links[0]);
    expect(t.response.status).toBe(200);
  });

  it("reads the last message, and one with no HTML part", async () => {
    for (const subject of ["First", "Second", "Third"]) {
      await PlainMailer.note(subject).deliverNow();
    }
    const message = await lastMessage();
    expect(message.subject).toBe("Third");
    expect(message.links).toEqual(["http://www.example.com/up"]);
  });

  it("says so when no message was written", async () => {
    await expect(lastMessage()).rejects.toThrow("letter_opener has written no message");
  });

  it("opens no browser", () => {
    expect(env.LAUNCHY_DRY_RUN).toBe("true");
  });
});
