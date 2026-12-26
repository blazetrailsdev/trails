import { ActionController } from "@blazetrails/actionpack";
import type { Teammate } from "../models/teammate.ts";
import { User } from "../models/user.ts";

export class ApplicationController extends ActionController.Base {
  declare authenticateTeammateBang: () => Promise<void>;
  declare authenticateUserBang: () => Promise<void>;
  declare currentTeammate: () => Promise<Teammate | null>;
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

  /** The account this visitor locked, while that same lock holds. Never set in production. */
  protected async lockedOutUser(): Promise<User | null> {
    const lock = (await this.session.get("locked_out_user")) as Record<string, unknown> | null;
    if (lock == null) return null;
    const user = await User.findBy({ id: lock.id, locked_at: lock.locked_at });
    return user?.isAccessLocked() ? user : null;
  }
}
