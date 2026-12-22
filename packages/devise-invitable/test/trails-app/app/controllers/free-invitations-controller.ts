import { InvitationsController } from "@blazetrails/devise-invitable/app/controllers/devise/invitations-controller";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel, rbFSend } from "@blazetrails/ruby-compat/object";
import type { InviterRecord } from "../../../../lib/inviter.js";

export class FreeInvitationsController extends InvitationsController {
  override authenticateInviterBang(): unknown {
    return null;
  }

  protected override async currentInviter(): Promise<InviterRecord | null> {
    return ((await rbFSend(this, "currentAdmin")) ??
      (await rbFSend(this, "currentUser"))) as InviterRecord | null;
  }

  override afterInvitePathFor(resource: unknown): unknown {
    return resource != null
      ? super.afterInvitePathFor(resource)
      : (this as unknown as { rootPath(): string }).rootPath();
  }
}

constSet(TopLevel, "FreeInvitationsController", FreeInvitationsController);
