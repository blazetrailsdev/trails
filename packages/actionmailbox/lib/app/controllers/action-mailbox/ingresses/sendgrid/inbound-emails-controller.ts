import { ActionDispatch } from "@blazetrails/actionpack";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { constSet } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { rbStrPlus } from "@blazetrails/ruby-compat/string/method-table";
import type { Logger } from "@blazetrails/activesupport";
import { ActionMailbox } from "../../../../../action-mailbox.js";
import { BaseController } from "../../base-controller.js";

export class InboundEmailsController extends BaseController {
  static {
    this.beforeAction(":authenticateByPassword");
    this.paramEncoding("create", "email", Encoding.ASCII_8BIT);
  }

  async create(): Promise<unknown> {
    try {
      return await ActionMailbox.InboundEmail.createAndExtractMessageIdBang(this.mail());
    } catch (error) {
      if (!(error instanceof JSON.ParserError)) throw error;
      (this as unknown as { logger?: Logger }).logger?.error(error.message);
      return this.head(ActionDispatch.Constants.UNPROCESSABLE_CONTENT);
    }
  }

  /** @internal */
  private mail(): Uint8Array {
    let rawEmail = this.params.require("email") as Uint8Array;
    if (this.params.isKey("envelope"))
      (this.envelope()["to"] as string[]).forEach((to) => {
        rawEmail = rbStrPlus(
          new TextEncoder().encode(`X-Original-To: ${to}\n`),
          rawEmail,
        ) as Uint8Array;
      });
    return rawEmail;
  }

  /** @internal */
  private envelope(): Record<string, unknown> {
    return JSON.parse(this.params.require("envelope") as string) as Record<string, unknown>;
  }
}

constSet(
  (ActionMailbox as unknown as Record<string, Record<string, object>>).Ingresses.Sendgrid,
  "InboundEmailsController",
  InboundEmailsController,
);
