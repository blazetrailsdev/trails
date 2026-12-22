import { InvitationsController } from "@blazetrails/devise-invitable/app/controllers/devise/invitations-controller";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class AdminsController extends InvitationsController {
  declare authenticateAdminBang: (options: { force: boolean }) => unknown;

  override authenticateInviterBang(): unknown {
    return this.authenticateAdminBang({ force: true });
  }
}

constSet(TopLevel, "AdminsController", AdminsController);
