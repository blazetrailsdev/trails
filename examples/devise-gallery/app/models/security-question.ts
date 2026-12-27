import { ApplicationRecord } from "./application-record.ts";

/** A question an account can choose. devise-security ships no model for them, or a page to choose one. */
export class SecurityQuestion extends ApplicationRecord {
  static {
    this.validates("locale", { presence: true });
    this.validates("name", { presence: true, uniqueness: true });
  }
}
