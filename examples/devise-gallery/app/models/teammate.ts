import type { Duration } from "@blazetrails/activesupport";
import type { Invitation } from "@blazetrails/devise-invitable/invitation.js";
import { ApplicationRecord } from "./application-record.ts";

type SentInvitations = ReturnType<typeof Invitation.pending>;

export class Teammate extends ApplicationRecord {
  declare static devise: (...modules: string[]) => void;
  declare static inviteFor: Duration;
  declare static invitationLimit: number;
  declare static inviteBang: (
    attributes: Record<string, unknown>,
    invitedBy?: Teammate | null,
  ) => Promise<Teammate>;

  declare password: string | null;
  declare passwordConfirmation: string | null;
  declare readonly invitationLimit: number;
  declare sentInvitations: SentInvitations;
  declare hasInvitationsLeft: () => Promise<boolean>;
  declare isValidPassword: (password: string) => Promise<boolean>;
  declare revokeInvitationBang: () => Promise<unknown>;
  declare skipPasswordChangeNotificationBang: () => void;

  static {
    this.devise(
      "databaseAuthenticatable",
      "recoverable",
      "rememberable",
      "validatable",
      "invitable",
    );
  }
}
