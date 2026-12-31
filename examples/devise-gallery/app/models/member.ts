import { ApplicationRecord } from "./application-record.ts";

export class Member extends ApplicationRecord {
  static {
    this.devise("magicLinkAuthenticatable", "registerable", "rememberable", "validatable");
  }
}
