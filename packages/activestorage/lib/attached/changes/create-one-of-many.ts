import { rbFSend } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import type { Attachment } from "../../app/models/active-storage/attachment.js";
import { Changes } from "../changes.js";
import { CreateOne } from "./create-one.js";

export class CreateOneOfMany extends CreateOne {
  /** @internal */
  protected override async findAttachment(): Promise<Attachment | null | undefined> {
    if (this.blob.isPersisted()) {
      const attachments = (await rbFSend(this.record, `${this.name}Attachments`)) as Attachment[];
      return attachments.find((attachment) => rbEqual(attachment.blob_id, this.blob.id));
    } else {
      const attachments = (await this.blob.attachments) as unknown as Attachment[];
      for (const attachment of attachments) {
        if (rbEqual(await attachment.record, this.record)) return attachment;
      }
    }
  }
}

Changes.CreateOneOfMany = CreateOneOfMany;
