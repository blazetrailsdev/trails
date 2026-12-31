import { ApplicationRecord } from "./application-record.ts";

export class Teammate extends ApplicationRecord {
  static {
    this.devise(
      "databaseAuthenticatable",
      "recoverable",
      "rememberable",
      "validatable",
      "invitable",
    );
  }
}
