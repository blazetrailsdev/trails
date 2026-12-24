import type {} from "@blazetrails/vitest-matchers";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { Mail, type Message as MailMessage } from "@blazetrails/mail";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { LetterOpener, Message } from "@blazetrails/letter-opener";

type Field = { value: unknown };

describe("Message", () => {
  const location = File.expandPath("../../tmp/message/tmp/letter_opener", import.meta.dirname);

  afterAll(() => {
    FileUtils.rmRf(File.expandPath("../../tmp/message", import.meta.dirname));
  });

  describe("#reply_to", () => {
    it("handles one email as a string", () => {
      const mail = Mail.new({ replyTo: "test@example.com" });
      const message = new Message(mail, { location });
      expect(message.replyTo()).toBe("test@example.com");
    });

    it("handles one email with display names", () => {
      const mail = Mail.new({ replyTo: "test <test@example.com>" });
      const message = new Message(mail, { location });
      expect(message.replyTo()).toBe("test <test@example.com>");
    });

    it("handles array of emails", () => {
      const mail = Mail.new({ replyTo: ["test1@example.com", "test2@example.com"] });
      const message = new Message(mail, { location });
      expect(message.replyTo()).toBe("test1@example.com, test2@example.com");
    });

    it("handles array of emails with display names", () => {
      const mail = Mail.new({
        replyTo: ["test1 <test1@example.com>", "test2 <test2@example.com>"],
      });
      const message = new Message(mail, { location });
      expect(message.replyTo()).toBe("test1 <test1@example.com>, test2 <test2@example.com>");
    });
  });

  describe("#subject", () => {
    it("handles UTF-8 charset subject", () => {
      const mail = Mail.new({ subject: "test_mail" });
      const message = new Message(mail, { location });
      expect(message.subject()).toBe("test_mail");
    });

    it("handles encode ISO-2022-JP charset subject", () => {
      const mail = Mail.new({ subject: "=?iso-2022-jp?B?GyRCJUYlOSVIJWEhPCVrGyhC?=" });
      const message = new Message(mail, { location });
      expect(message.subject()).toBe("テストメール");
    });
  });

  describe("#to", () => {
    it("handles one email as a string", () => {
      const mail = Mail.new({ to: "test@example.com" });
      const message = new Message(mail, { location });
      expect(message.to()).toBe("test@example.com");
    });

    it("handles one email with display names", () => {
      const mail = Mail.new({ to: "test <test@example.com>" });
      const message = new Message(mail, { location });
      expect(message.to()).toBe("test <test@example.com>");
    });

    it("handles array of emails", () => {
      const mail = Mail.new({ to: ["test1@example.com", "test2@example.com"] });
      const message = new Message(mail, { location });
      expect(message.to()).toBe("test1@example.com, test2@example.com");
    });

    it("handles array of emails with display names", () => {
      const mail = Mail.new({ to: ["test1 <test1@example.com>", "test2 <test2@example.com>"] });
      const message = new Message(mail, { location });
      expect(message.to()).toBe("test1 <test1@example.com>, test2 <test2@example.com>");
    });
  });

  describe("#cc", () => {
    it("handles one cc email as a string", () => {
      const mail = Mail.new({ cc: "test@example.com" });
      const message = new Message(mail, { location });
      expect(message.cc()).toBe("test@example.com");
    });

    it("handles one cc email with display name", () => {
      const mail = Mail.new({ cc: ["test <test1@example.com>", "test2 <test2@example.com>"] });
      const message = new Message(mail, { location });
      expect(message.cc()).toBe("test <test1@example.com>, test2 <test2@example.com>");
    });

    it("handles array of cc emails", () => {
      const mail = Mail.new({ cc: ["test1@example.com", "test2@example.com"] });
      const message = new Message(mail, { location });
      expect(message.cc()).toBe("test1@example.com, test2@example.com");
    });

    it("handles array of cc emails with display names", () => {
      const mail = Mail.new({ cc: ["test <test1@example.com>", "test2 <test2@example.com>"] });
      const message = new Message(mail, { location });
      expect(message.cc()).toBe("test <test1@example.com>, test2 <test2@example.com>");
    });
  });

  describe("#bcc", () => {
    it("handles one bcc email as a string", () => {
      const mail = Mail.new({ bcc: "test@example.com" });
      const message = new Message(mail, { location });
      expect(message.bcc()).toBe("test@example.com");
    });

    it("handles one bcc email with display name", () => {
      const mail = Mail.new({ bcc: ["test <test1@example.com>", "test2 <test2@example.com>"] });
      const message = new Message(mail, { location });
      expect(message.bcc()).toBe("test <test1@example.com>, test2 <test2@example.com>");
    });

    it("handles array of bcc emails", () => {
      const mail = Mail.new({ bcc: ["test1@example.com", "test2@example.com"] });
      const message = new Message(mail, { location });
      expect(message.bcc()).toBe("test1@example.com, test2@example.com");
    });

    it("handles array of bcc emails with display names", () => {
      const mail = Mail.new({ bcc: ["test <test1@example.com>", "test2 <test2@example.com>"] });
      const message = new Message(mail, { location });
      expect(message.bcc()).toBe("test <test1@example.com>, test2 <test2@example.com>");
    });
  });

  describe("#sender", () => {
    it("handles one email as a string", () => {
      const mail = Mail.new({ sender: "sender@example.com" });
      const message = new Message(mail, { location });
      expect(message.sender()).toBe("sender@example.com");
    });

    it("handles one email as a string with display name", () => {
      const mail = Mail.new({ sender: "test <test@example.com>" });
      const message = new Message(mail, { location });
      expect(message.sender()).toBe("test <test@example.com>");
    });

    it("handles array of emails", () => {
      const mail = Mail.new({ sender: ["sender1@example.com", "sender2@example.com"] });
      const message = new Message(mail, { location });
      expect(message.sender()).toBe("sender1@example.com, sender2@example.com");
    });

    it("handles array of emails with display names", () => {
      const mail = Mail.new({ sender: ["test <test1@example.com>", "test2 <test2@example.com>"] });
      const message = new Message(mail, { location });
      expect(message.sender()).toBe("test <test1@example.com>, test2 <test2@example.com>");
    });
  });

  describe("#<=>", () => {
    it("sorts rich type before plain type", () => {
      const double = (contentType: string) =>
        ({ contentType: () => contentType }) as unknown as MailMessage;
      const plain = new Message(double("text/plain"), { location });
      const rich = new Message(double("text/html"), { location });
      expect([plain, rich].sort((a, b) => a.compareTo(b))).toEqual([rich, plain]);
    });
  });

  describe("#auto_link", () => {
    const message = new Message(Mail.new(), { location });

    it("does not modify unlinkable text", () => {
      const text = "the quick brown fox jumped over the lazy dog";
      expect(message.autoLink(text)).toBe(text);
    });

    it("adds links for http", () => {
      const raw = "Link to http://localhost:3000/example/path path";
      const linked =
        'Link to <a href="http://localhost:3000/example/path">http://localhost:3000/example/path</a> path';
      expect(message.autoLink(raw)).toBe(linked);
    });
  });

  describe("#body", () => {
    it("handles UTF-8 charset body correctly, with QP CTE, for a non-multipart message", () => {
      const mail = Mail.new({ sender: "sender@example.com" }, function (this: MailMessage) {
        this.contentType("text/html; charset=UTF-8");
        this.contentTransferEncoding("quoted-printable");
        this.body("☃");
      });
      const message = new Message(mail, { location });
      expect(rbObjEncoding(message.body()).name).toBe("UTF-8");
    });

    it("handles UTF-8 charset HTML part body correctly, with QP CTE, for a multipart message", () => {
      const mail = Mail.new({ sender: "sender@example.com" }, function (this: MailMessage) {
        this.htmlPart(function (this: MailMessage) {
          this.contentType("text/html; charset=UTF-8");
          this.contentTransferEncoding("quoted-printable");
          this.body("☃");
        });
      });
      const message = new Message(mail, { location, part: mail.htmlPart() as MailMessage });
      expect(rbObjEncoding(message.body()).name).toBe("UTF-8");
    });

    it("handles UTF-8 charset text part body correctly, with QP CTE, for a multipart message", () => {
      const mail = Mail.new({ sender: "sender@example.com" }, function (this: MailMessage) {
        this.textPart(function (this: MailMessage) {
          this.contentType("text/plain; charset=UTF-8");
          this.contentTransferEncoding("quoted-printable");
          this.body("☃");
        });
      });
      const message = new Message(mail, { location, part: mail.textPart() as MailMessage });
      expect(rbObjEncoding(message.body()).name).toBe("UTF-8");
    });
  });

  describe("#render", () => {
    it("records the saved email path for plain content type", async () => {
      const mail = Mail.new({ subject: "test_mail" });
      const message = new Message(mail, { location });
      await message.render();
      expect((mail.get("location_plain") as Field).value).toEndWith("tmp/letter_opener/plain.html");
    });

    it("records the saved email path for rich content type", async () => {
      const mail = Mail.new({ contentType: "text/html", subject: "test_mail" });
      const message = new Message(mail, { location });
      await message.render();
      expect((mail.get("location_rich") as Field).value).toEndWith("tmp/letter_opener/rich.html");
    });
  });

  describe(".rendered_messages", () => {
    const configuration = LetterOpener.configuration();
    const { location: originalLocation, messageTemplate } = configuration;

    afterEach(() => {
      Object.assign(configuration, { location: originalLocation, messageTemplate });
    });

    it("uses configured default template if options not given", async () => {
      configuration.location = location;
      const messages = await Message.renderedMessages(Mail.new());
      expect(await messages[0].template()).not.toBeNull();
    });

    it("fails if necessary defaults are not provided", async () => {
      configuration.location = null;
      await expect(Message.renderedMessages(Mail.new())).rejects.toThrow(ArgumentError);
    });

    it("fails if necessary defaults are not provided", async () => {
      configuration.messageTemplate = null;
      await expect(Message.renderedMessages(Mail.new())).rejects.toThrow(ArgumentError);
    });
  });
});
