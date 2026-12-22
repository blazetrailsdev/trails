import { InvitationsController } from "@blazetrails/devise-invitable/app/controllers/devise/invitations-controller";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { User } from "../models/user.js";

export class BooleanInviterInvitationsController extends InvitationsController {
  override authenticateInviterBang(): unknown {
    return true;
  }

  currentUser(): Promise<User | null> {
    return User.findBy({ email: "boolean-inviter@example.com" }) as Promise<User | null>;
  }
}

constSet(TopLevel, "BooleanInviterInvitationsController", BooleanInviterInvitationsController);
