import { InvitationsController } from "@blazetrails/devise-invitable/app/controllers/devise/invitations-controller";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel, rbFSend } from "@blazetrails/ruby-compat/object";

export class AdminsController extends InvitationsController {
  override authenticateInviterBang(): unknown {
    return rbFSend(this, "authenticateAdminBang", { force: true });
  }
}

constSet(TopLevel, "AdminsController", AdminsController);
