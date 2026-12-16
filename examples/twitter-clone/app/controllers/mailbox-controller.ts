import { readdir, readFile } from "node:fs/promises";
import { Trails } from "@blazetrails/trailties";
import { ApplicationController } from "./application-controller.ts";

/**
 * Development only: shows what the `file` delivery method wrote to tmp/mails,
 * one file per recipient, so the confirmation, unlock and password-reset
 * links Devise mails can be followed without a mail server.
 */
export class MailboxController extends ApplicationController {
  declare mailboxes: { recipient: string; links: string[]; body: string }[];

  async index(): Promise<void> {
    const dir = Trails.root()!.join("tmp/mails").toString();
    const recipients = await readdir(dir).catch(() => [] as string[]);
    this.mailboxes = [];
    for (const recipient of recipients.sort()) {
      const body = await readFile(`${dir}/${recipient}`, "utf8");
      const links = [...body.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replaceAll("&amp;", "&"));
      this.mailboxes.push({ recipient, links, body });
    }
  }
}
