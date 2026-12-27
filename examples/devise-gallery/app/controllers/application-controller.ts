import { ActionController } from "@blazetrails/actionpack";
import type { Member } from "../models/member.ts";
import type { Teammate } from "../models/teammate.ts";
import type { TwoFactorUser } from "../models/two-factor-user.ts";
import type { User } from "../models/user.ts";

export class ApplicationController extends ActionController.Base {
  declare authenticateMemberBang: () => Promise<void>;
  declare authenticateTeammateBang: () => Promise<void>;
  declare authenticateTwoFactorUserBang: () => Promise<void>;
  declare authenticateUserBang: () => Promise<void>;
  declare currentMember: () => Promise<Member | null>;
  declare currentTeammate: () => Promise<Teammate | null>;
  declare currentTwoFactorUser: () => Promise<TwoFactorUser | null>;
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

  /** Where devise-passwordless goes once it has sent a link. Only members sign in with one. */
  override afterMagicLinkSentPathFor(_resourceOrScope: unknown): string {
    return this.memberRootPath();
  }
}
