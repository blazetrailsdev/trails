import { InvitationsController } from "@blazetrails/devise-invitable/app/controllers/devise/invitations-controller";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel, rbFSend } from "@blazetrails/ruby-compat/object";

export class RestrictedInvitationsController extends InvitationsController {
  override async authenticateInviterBang(): Promise<unknown> {
    if ((await rbFSend(this, "currentAdmin")) != null) return null;

    return await this.redirectBack({
      fallbackLocation: (this as unknown as { rootPath(): string }).rootPath(),
      alert: "You are not authorized to access this page",
    });
  }
}

constSet(TopLevel, "RestrictedInvitationsController", RestrictedInvitationsController);
