import { ApplicationRecord } from "./application-record.ts";

/** A question an account can choose. devise-security's README gives this model for an app to add. */
export class SecurityQuestion extends ApplicationRecord {
  static {
    this.validates("locale", { presence: true });
    this.validates("name", { presence: true, uniqueness: true });
  }
}
