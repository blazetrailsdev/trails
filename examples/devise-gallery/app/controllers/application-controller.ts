import { ActionController } from "@blazetrails/actionpack";
import { User } from "../models/user.ts";

export class ApplicationController extends ActionController.Base {
  declare authenticateUserBang: () => Promise<void>;
  declare currentUser: () => Promise<User | null>;
  declare userSession: () => Promise<Record<string, unknown>>;

  /**
   * An expired password, or a code to enter, holds back the strict account's page and no
   * other. devise-security checks every signed-in account on every page otherwise.
   */
  protected isIgnorePasswordExpire(): boolean {
    return true;
  }

  protected isIgnoreParanoidVerificationCode(): boolean {
    return true;
  }

  /** The account this visitor has just locked, while it is still locked. Never set in production. */
  protected async lockedOutUser(): Promise<User | null> {
    const user = await User.findBy({ id: await this.session.get("locked_out_user_id") });
    return user?.isAccessLocked() ? user : null;
  }
}
