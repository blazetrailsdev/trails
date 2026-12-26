import { InvitationsController as DeviseInvitationsController } from "@blazetrails/devise-invitable/app/controllers/devise/invitations-controller.js";

/** Devise's own controller, whose `edit` page here can also decline. */
export class InvitationsController extends DeviseInvitationsController {}
