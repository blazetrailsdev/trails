import { afterEach, describe, expect, it } from "vitest";
import { Mail, type Message as MailMessage } from "@blazetrails/mail";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Message } from "@blazetrails/letter-opener";

describe("Message", () => {
  const root = File.expandPath("../../tmp/message-trails", import.meta.dirname);
  const location = File.join(root, "mail");

  afterEach(() => {
    FileUtils.rmRf(root);
  });

  it("escapes HTML in the subject, the addresses and the body", async () => {
    const mail = Mail.new(function (this: MailMessage) {
      for (const name of ["from", "sender", "replyTo", "to", "cc", "bcc"] as const) {
        this[name](`"<i>${name}</i>" <${name}@example.com>`);
      }
      this.subject("<i>subject</i>");
      this.textPart(function (this: MailMessage) {
        this.body("<i>text</i>");
      });
      this.htmlPart(function (this: MailMessage) {
        this.contentType("text/html; charset=UTF-8");
        this.body('<i title="a">html</i>');
      });
    });
    const [rich, plain] = await Message.renderedMessages(mail, { location });

    for (const page of [File.read(rich.filepath()), File.read(plain.filepath())]) {
      expect(page).not.toMatch(/<i[ >]/);
      for (const name of ["from", "sender", "replyTo", "to", "cc", "bcc", "subject"]) {
        expect(page).toContain(`&lt;i&gt;${name}&lt;/i&gt;`);
      }
    }
    expect(File.read(plain.filepath())).toContain("&lt;i&gt;text&lt;/i&gt;");
    expect(File.read(rich.filepath())).toContain("&lt;i title=&quot;a&quot;&gt;html&lt;/i&gt;");
  });

  it("keeps an attachment inside the message's directory", async () => {
    const mail = Mail.new({ subject: "test_mail" });
    await mail.attachments().set("../../escaped.txt", "a");
    await mail.attachments().set("..\\..\\escaped.txt", "b");
    await mail.attachments().set("/etc/escaped.txt", "c");
    await new Message(mail, { location }).render();

    expect(Dir.children(File.dirname(root))).not.toContain("escaped.txt");
    expect(Dir.children(root)).toEqual(["mail"]);
    expect(Dir.children(location).sort()).toEqual(["attachments", "plain.html"]);
    expect(Dir.children(File.join(location, "attachments")).sort()).toEqual([
      "-etc-escaped.txt",
      "..-..-escaped.txt",
    ]);
  });

  it("replaces every character that Ruby's tr does", () => {
    const message = new Message(Mail.new(), { location });
    const attachment = { filename: () => " a\u202Eb%c$d|e:f;g/h\ti\rj\nk\\l " };
    expect(message.attachmentFilename(attachment as never)).toBe("a-b-c-d-e-f-g-h-i-j-k-l");
  });

  it("raises Errno::ENOENT for a template that does not exist", async () => {
    const message = new Message(Mail.new(), { location, messageTemplate: "missing" });
    await expect(message.template()).rejects.toThrow(Errno.ENOENT);
    await expect(message.render()).rejects.toThrow(Errno.ENOENT);
  });
});
