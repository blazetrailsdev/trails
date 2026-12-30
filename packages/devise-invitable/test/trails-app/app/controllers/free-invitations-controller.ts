import { InvitationsController } from "@blazetrails/devise-invitable/app/controllers/devise/invitations-controller";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { InviterRecord } from "../../../../lib/inviter.js";

export class FreeInvitationsController extends InvitationsController {
  declare currentAdmin: () => Promise<InviterRecord | null>;
  declare currentUser: () => Promise<InviterRecord | null>;
  declare rootPath: () => string;

  override authenticateInviterBang(): unknown {
    return null;
  }

  protected override async currentInviter(): Promise<InviterRecord | null> {
    return (await this.currentAdmin()) ?? (await this.currentUser());
  }

  override afterInvitePathFor(resource: unknown): string | Promise<string> {
    return resource != null ? super.afterInvitePathFor(resource) : this.rootPath();
  }
}

constSet(TopLevel, "FreeInvitationsController", FreeInvitationsController);
