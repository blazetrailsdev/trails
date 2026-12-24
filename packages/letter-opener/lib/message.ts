import type { Message as MailMessage } from "@blazetrails/mail";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import type { Encoding } from "@blazetrails/ruby-compat/encoding";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { sprintf } from "@blazetrails/ruby-compat/kernel-format";
import { rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { scrub } from "@blazetrails/ruby-compat/string/scrub";
import { trTrans } from "@blazetrails/ruby-compat/string/tr";
import { TSE } from "@blazetrails/ruby-compat/tse";
import { RFC2396Parser } from "@blazetrails/ruby-compat/uri";
import { rbFBinding } from "@blazetrails/ruby-compat/variable";
import { LetterOpener } from "./letter-opener.js";

const __FILE__ = import.meta.filename;

export interface MessageOptions {
  location?: string | Pathname | null;
  part?: MailMessage | null;
  messageTemplate?: string | null;
}

type Attachment = ReturnType<MailMessage["attachments"]>[number];

export class Message {
  readonly mail: MailMessage;

  private _location: string | Pathname;
  private _part: MailMessage | null | undefined;
  private _template: string;
  private _attachments: [filename: string, path: string][];
  private _body?: string;
  private _from?: string;
  private _sender?: string;
  private _subject?: string | null;
  private _to?: string;
  private _cc?: string;
  private _bcc?: string;
  private _replyTo?: string;

  static async renderedMessages(
    mail: MailMessage,
    options: MessageOptions = {},
  ): Promise<Message[]> {
    const messages: Message[] = [];
    const htmlPart = mail.htmlPart();
    if (htmlPart) messages.push(new this(mail, { ...options, part: htmlPart }));
    const textPart = mail.textPart();
    if (textPart) messages.push(new this(mail, { ...options, part: textPart }));
    if (messages.length === 0) messages.push(new this(mail, options));
    for (const message of messages) await message.render();
    return messages.sort((a, b) => a.compareTo(b));
  }

  static readonly ERROR_MSG = "%s or default configuration must be given";

  constructor(mail: MailMessage, options: MessageOptions = {}) {
    this.mail = mail;
    this._location = (options.location ?? LetterOpener.configuration().location)!;
    this._part = options.part;
    this._template = (options.messageTemplate ?? LetterOpener.configuration().messageTemplate)!;
    this._attachments = [];

    if (this._location == null) {
      throw new ArgumentError(sprintf(Message.ERROR_MSG, "options[:location]"));
    }
    if (this._template == null) {
      throw new ArgumentError(sprintf(Message.ERROR_MSG, "options[:message_template]"));
    }
  }

  async render(): Promise<void> {
    await FileUtils.mkdirPAsync(this._location.toString());

    if (this.mail.attachments().length > 0) {
      const attachmentsDir = File.join(this._location, "attachments");
      await FileUtils.mkdirPAsync(attachmentsDir);
      for (const attachment of this.mail.attachments()) {
        const filename = this.attachmentFilename(attachment);
        const path = File.join(attachmentsDir, filename);

        if (!(await File.isExistAsync(path))) {
          await File.openAsync(path, "wb", (f) => f.writeAsync(attachment.body().rawSource));
        }

        this._attachments.push([attachment.filename() as string, `attachments/${filename}`]);
      }
    }

    await File.openAsync(this.filepath(), "w", async (f) => {
      const erb = new TSE(await this.template());
      erb.filename = File.expandPath(`../templates/${this._template}.html.tse`, __FILE__);
      await f.writeAsync(await erb.result(rbFBinding(this)));
    });

    this.mail.set(`location_${this.type()}`, this.filepath());
  }

  async template(): Promise<string> {
    return File.readAsync(File.expandPath(`../templates/${this._template}.html.tse`, __FILE__));
  }

  filepath(): string {
    return File.join(this._location, `${this.type()}.html`);
  }

  contentType(): string | null {
    return ((this._part && this._part.contentType()) ?? this.mail.contentType()) as string | null;
  }

  body(): string {
    return (this._body ??= (() => {
      let body = rbObjAsString((this._part || this.mail).decoded());

      for (const attachment of this.mail.attachments()) {
        body = body.replaceAll(
          attachment.url(),
          () => `attachments/${this.attachmentFilename(attachment)}`,
        );
      }

      return body;
    })());
  }

  from(): string {
    return (this._from ??= rbFArray(this.mail.get("from")).join(", "));
  }

  sender(): string {
    return (this._sender ??= rbFArray(this.mail.get("sender")).join(", "));
  }

  subject(): string | null {
    return (this._subject ??= this.mail.subject() as string | null);
  }

  to(): string {
    return (this._to ??= rbFArray(this.mail.get("to")).join(", "));
  }

  cc(): string {
    return (this._cc ??= rbFArray(this.mail.get("cc")).join(", "));
  }

  bcc(): string {
    return (this._bcc ??= rbFArray(this.mail.get("bcc")).join(", "));
  }

  replyTo(): string {
    return (this._replyTo ??= rbFArray(this.mail.get("reply-to")).join(", "));
  }

  type(): "rich" | "plain" {
    return /html/.test(this.contentType() ?? "") ? "rich" : "plain";
  }

  encoding(): Encoding | string {
    return rbObjRespondTo(this.body(), "encoding") ? rbObjEncoding(this.body()) : "utf-8";
  }

  autoLink(text: string): string {
    return text.replace(
      new RegExp(new RFC2396Parser().makeRegexp(["https", "http"]), "g"),
      (link) => `<a href="${link}">${link}</a>`,
    );
  }

  h(content: string): string {
    return CGI.escapeHTML(content);
  }

  attachmentFilename(attachment: Attachment): string {
    return trTrans(
      strip(scrub(attachment.filename() as string, "\uFFFD")),
      "\u202E%$|:;/\t\r\n\\",
      "-",
      false,
    );
  }

  compareTo(other: Message): number {
    const order = ["rich", "plain"];
    return order.indexOf(this.type()) - order.indexOf(other.type());
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Message, null, "LetterOpener::Message"]]);
