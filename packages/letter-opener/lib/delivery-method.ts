import { Time } from "@blazetrails/date";
import type { Message as MailMessage } from "@blazetrails/mail";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { File } from "@blazetrails/ruby-compat/file";
import { toS } from "@blazetrails/ruby-compat/object";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { trTrans } from "@blazetrails/ruby-compat/string/tr";
import { Launchy } from "./launchy.js";
import { LetterOpener } from "./letter-opener.js";
import { Message } from "./message.js";

export interface DeliveryMethodSettings {
  location?: string | Pathname | null;
  messageTemplate?: string | null;
  fileUriScheme?: string | null;
  [option: string]: unknown;
}

export class InvalidOption extends StandardError {}

export class DeliveryMethod {
  static readonly InvalidOption = InvalidOption;

  settings: DeliveryMethodSettings;

  constructor(options: DeliveryMethodSettings = {}) {
    options.messageTemplate ??= LetterOpener.configuration().messageTemplate;
    options.location ??= LetterOpener.configuration().location;
    options.fileUriScheme ??= LetterOpener.configuration().fileUriScheme;

    if (options.location == null) {
      throw new InvalidOption(
        "A location option is required when using the Letter Opener delivery method",
      );
    }

    this.settings = options;
  }

  async deliverBang(mail: MailMessage): Promise<unknown> {
    this.validateMailBang(mail);
    const location = File.join(
      this.settings.location!,
      `${trTrans(toS(new Number(Time.now().toF())), ".", "_", false)}_${Digest.SHA1.hexdigest(mail.encoded()).slice(0, 7)}`,
    );

    const messages = await Message.renderedMessages(mail, {
      location,
      messageTemplate: this.settings.messageTemplate,
    });
    return Launchy.open(`${this.settings.fileUriScheme ?? ""}${messages[0].filepath()}`);
  }

  /** @internal */
  private validateMailBang(mail: MailMessage): void {
    const from = mail.smtpEnvelopeFrom() as string | null;
    if (from == null || from.length === 0) {
      throw new ArgumentError("SMTP From address may not be blank");
    }

    const to = mail.smtpEnvelopeTo() as string | string[] | null;
    if (to == null || to.length === 0) {
      throw new ArgumentError("SMTP To address may not be blank");
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => DeliveryMethod, null, "LetterOpener::DeliveryMethod"],
  [() => InvalidOption, null, "LetterOpener::DeliveryMethod::InvalidOption"],
]);
