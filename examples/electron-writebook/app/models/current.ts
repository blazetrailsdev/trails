import { CurrentAttributes, isPresent } from "@blazetrails/activesupport";
import { Account } from "./account.ts";
import type { Session } from "./session.ts";
import type { User } from "./user.ts";

export class Current extends CurrentAttributes {
  declare static session: Session | null | undefined;
  declare static user: User | null | undefined;
  declare static setSession: (value: Session | null | undefined) => Promise<void>;
  declare static account: () => Promise<Account | null>;
  declare session: Session | null | undefined;
  declare user: User | null | undefined;

  static {
    this.attribute("session", "user");
    this.methodAdded("setSession");
    this.methodAdded("account");
  }

  async setSession(value: Session | null | undefined): Promise<void> {
    this.session = value;

    if (isPresent(value)) {
      this.user = await this.session!.user;
    }
  }

  async account(): Promise<Account | null> {
    return await Account.first();
  }
}
