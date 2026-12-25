import { CurrentAttributes, delegate } from "@blazetrails/activesupport";
import { Account } from "./account.ts";
import type { Session } from "./session.ts";
import type { User } from "./user.ts";

interface CurrentRequest {
  host: string;
  protocol: string;
}

export class Current extends CurrentAttributes {
  declare static session: Session | null | undefined;
  declare static user: User | null | undefined;
  declare static request: CurrentRequest | null | undefined;
  declare static requestHost: string | null;
  declare static requestProtocol: string | null;

  static {
    this.attribute("session", "user", "request", "_account");

    delegate.call(this.prototype, "host", "protocol", {
      to: "request",
      prefix: true,
      allowNil: true,
    });
  }

  static async setSession(value: Session | null | undefined): Promise<void> {
    this.session = value;

    if (value != null) {
      this.user = await this.session!.user;
    }
  }

  // a route's `direct` block is synchronous, so it reads the account `account()` loaded for this request.
  /** @noRailsEquivalent PERMANENT */
  declare static _account: Account | null | undefined;

  static async account(): Promise<Account | null> {
    return (this._account = await Account.first());
  }
}
