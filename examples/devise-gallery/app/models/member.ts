import { ApplicationRecord } from "./application-record.ts";

export class Member extends ApplicationRecord {
  declare encodePasswordlessToken: (options?: { expiresAt?: Temporal.Instant }) => string;
  declare sendMagicLink: (options?: { rememberMe?: unknown }) => Promise<void>;

  static {
    this.devise("magicLinkAuthenticatable", "registerable", "rememberable", "validatable");
  }
}
