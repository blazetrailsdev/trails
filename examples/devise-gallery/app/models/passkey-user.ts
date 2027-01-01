import { ApplicationRecord } from "./application-record.ts";

/** Never add a `devise-two-factor` module here: each gem has its own password step. */
export class PasskeyUser extends ApplicationRecord {
  static {
    this.devise("databaseAuthenticatable", "registerable", "validatable", "passkeyAuthenticatable");
  }
}
