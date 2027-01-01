import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Account } from "./account.js";
import { ApplicationRecord } from "./application-record.js";

export class WebauthnCredential extends ApplicationRecord {
  declare external_id: string;
  declare name: string;
  declare public_key: string;
  declare sign_count: number;
  declare authentication_factor: string | null;
  declare discoverable: boolean;
  declare uv_initialized: boolean;
  declare hasDiscoverable: boolean;
  declare hasUv_initialized: boolean;
  declare account: Account | Promise<Account | null> | null;
  declare isFirstFactor: () => boolean;
  declare isSecondFactor: () => boolean;

  static {
    constSet(TopLevel, "WebauthnCredential", this);
    this.belongsTo("account");
    this.validates("external_id", "public_key", "name", "sign_count", { presence: true });
    this.validates("external_id", { uniqueness: true });

    this.enum("authentication_factor", { first_factor: 0, second_factor: 1 });

    this.scope("passkey", function (this: { firstFactor(): unknown }) {
      return this.firstFactor();
    });
  }
}
