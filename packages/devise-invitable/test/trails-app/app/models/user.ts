import { constSet, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { TopLevel, rbModAttrReader, rbModAttrWriter } from "@blazetrails/ruby-compat/object";
import type { Invitation } from "../../../../lib/invitation.js";
import type { InvitableModel, InvitableModelClass } from "../../../orm/active-record.js";
import { PARENT_MODEL_CLASS } from "../../config/application.js";

export const Current: { token: string | null } = { token: null };

export interface User extends InvitableModel {
  username: string | null;
  profile_id: number | null;
  active: boolean | null;
  options: Record<string, unknown> | null;
}

export class User extends (PARENT_MODEL_CLASS as typeof PARENT_MODEL_CLASS & InvitableModelClass) {
  declare beforeInvitationCreatedCallbackWorks: boolean | undefined;
  declare afterInvitationCreatedCallbackWorks: boolean | undefined;
  declare afterInvitationAcceptedCallbackWorks: boolean | undefined;
  declare bio: string | null | undefined;
  declare invitationDataAfterAcceptance: Record<string, unknown> | null | undefined;
  declare invitationDataBeforeCreation: Record<string, unknown> | null | undefined;
  declare token: unknown;
  declare testingAcceptedOrNotInvited: boolean | undefined;

  static {
    const accessors = [
      "beforeInvitationCreatedCallbackWorks",
      "afterInvitationCreatedCallbackWorks",
      "afterInvitationAcceptedCallbackWorks",
      "bio",
      "invitationDataAfterAcceptance",
      "invitationDataBeforeCreation",
      "token",
      "testingAcceptedOrNotInvited",
    ];
    rbModAttrReader(this, ...accessors);
    rbModAttrWriter(this, ...accessors);

    this.devise(
      "databaseAuthenticatable",
      "registerable",
      "validatable",
      "confirmable",
      "invitable",
      "recoverable",
      { createResourceOnInvitation: true },
    );

    this.validates("username", { length: { maximum: 20 } });

    this.validates("username", {
      presence: true,
      if: ":isTestingAcceptedOrNotInvitedValidator",
    });
    this.validates("bio", { presence: true, if: ":isInvitationAccepted" });

    this.afterInvitationCreated((object: User) => {
      object.afterInvitationCreatedCallbackWorks = true;
    });

    this.beforeInvitationCreated((object: User) => {
      object.beforeInvitationCreatedCallbackWorks = true;
      object.invitationDataBeforeCreation = (object.currentInvitation as Invitation).invitationData;
    });

    this.afterInvitationAccepted((object: User) => {
      object.afterInvitationAcceptedCallbackWorks = true;
      object.invitationDataAfterAcceptance = (
        object.currentInvitation as Invitation
      ).invitationData;
    });
  }

  async isTestingAcceptedOrNotInvitedValidator(): Promise<boolean> {
    return !!this.testingAcceptedOrNotInvited && (await this.isAcceptedOrNotInvited());
  }

  sendDeviseNotification(
    method: string,
    raw: unknown = null,
    ...args: unknown[]
  ): Promise<unknown> {
    Current.token = raw as string | null;
    return rbCallSuper(
      this,
      User.prototype.sendDeviseNotification,
      method,
      raw,
      ...args,
    ) as Promise<unknown>;
  }
}

constSet(TopLevel, "User", User);
