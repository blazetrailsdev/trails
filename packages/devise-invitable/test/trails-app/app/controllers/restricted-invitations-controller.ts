import { InvitationsController } from "@blazetrails/devise-invitable/app/controllers/devise/invitations-controller";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class RestrictedInvitationsController extends InvitationsController {
  declare currentAdmin: () => Promise<unknown>;
  declare rootPath: () => string;

  override async authenticateInviterBang(): Promise<unknown> {
    if ((await this.currentAdmin()) != null) return null;

    return await this.redirectBack({
      fallbackLocation: this.rootPath(),
      alert: "You are not authorized to access this page",
    });
  }
}

constSet(TopLevel, "RestrictedInvitationsController", RestrictedInvitationsController);
