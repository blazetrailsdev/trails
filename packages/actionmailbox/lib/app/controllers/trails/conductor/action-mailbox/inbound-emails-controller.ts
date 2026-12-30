import { Trails } from "@blazetrails/trailties";
import { constSet } from "@blazetrails/ruby-compat/include";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { isPresent } from "@blazetrails/activesupport";
import type { Parameters, UploadedFile } from "@blazetrails/actionpack";
import { Mail, type Message } from "@blazetrails/mail";
import { ActionMailbox } from "../../../../../action-mailbox.js";
import type { InboundEmail } from "../../../../models/action-mailbox/inbound-email.js";
import "../../../action-mailbox/base-controller.js";

export class InboundEmailsController extends Trails.Conductor.BaseController {
  declare inboundEmails: InboundEmail[];
  declare inboundEmail: InboundEmail;

  async index(): Promise<void> {
    this.inboundEmails = await ActionMailbox.InboundEmail.order({ created_at: "desc" });
  }

  new(): void {}

  async show(): Promise<void> {
    this.inboundEmail = await ActionMailbox.InboundEmail.find(this.params.get("id"));
  }

  async create(): Promise<void> {
    const inboundEmail = await this.createInboundEmail(await this.newMail());
    await this.redirectTo(this.mainApp.trailsConductorInboundEmailUrl(inboundEmail));
  }

  /** @internal */
  private async newMail(): Promise<Message> {
    const mail = Mail.new(this.mailParams().except("attachments").toH());
    const bcc = mail.get("bcc") as { includeInHeaders: boolean } | null;
    if (bcc != null) bcc.includeInHeaders = true;
    const attachments = this.mailParams().get("attachments") as UploadedFile[] | null;
    for (const attachment of attachments?.filter((a) => isPresent(a)) ?? []) {
      await mail.addFile({ filename: attachment.originalFilename!, content: attachment.read() });
    }
    return mail;
  }

  /** @internal */
  private mailParams(): Parameters {
    return this.params.expect({
      mail: [
        "from",
        "to",
        "cc",
        "bcc",
        "x_original_to",
        "in_reply_to",
        "subject",
        "body",
        { attachments: [] },
      ] as const,
    });
  }

  /** @internal */
  private async createInboundEmail(mail: Message): Promise<InboundEmail | null> {
    return ActionMailbox.InboundEmail.createAndExtractMessageIdBang(mail.toString());
  }
}

constSet(
  constGet(Trails, "Conductor::ActionMailbox") as object,
  "InboundEmailsController",
  InboundEmailsController,
);

type MainApp<Helper extends string> = { mainApp: Record<Helper, (...args: unknown[]) => string> };

declare module "@blazetrails/actionview" {
  interface ViewAssigns {
    "trails/conductor/action-mailbox/inbound-emails/index": Pick<
      InboundEmailsController,
      "inboundEmails"
    > &
      MainApp<
        | "newTrailsConductorInboundEmailPath"
        | "newTrailsConductorInboundEmailSourcePath"
        | "trailsConductorInboundEmailPath"
      >;
    "trails/conductor/action-mailbox/inbound-emails/new": MainApp<"trailsConductorInboundEmailsPath">;
    "trails/conductor/action-mailbox/inbound-emails/show": Pick<
      InboundEmailsController,
      "inboundEmail"
    > &
      MainApp<
        | "trailsConductorInboundEmailsPath"
        | "trailsConductorInboundEmailReroutePath"
        | "trailsConductorInboundEmailIncineratePath"
      >;
    "trails/conductor/action-mailbox/inbound-emails/sources": MainApp<"trailsConductorInboundEmailSourcesPath">;
  }
}
