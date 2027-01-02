import { ApplicationRecord } from "./application-record.ts";

/**
 * One login with a provider, linked to one everything account. Only `provider` and `uid` find it: the
 * email is the one the provider sent when it was linked, or the one typed at sign-up, and is only shown.
 */
export class Identity extends ApplicationRecord {
  static {
    this.belongsTo("everything");
    this.validates("provider", "uid", { presence: true });
    this.validates("uid", { uniqueness: { scope: "provider" } });
  }

  label(): string {
    return this.email || this.uid;
  }
}
