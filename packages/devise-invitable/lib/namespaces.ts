import { Autoload, TopLevel, extend, type Extended } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";

type AutoloadModule = Autoload.Autoload & Extended<typeof Autoload>;

/** @noRailsEquivalent PERMANENT */
export interface DeviseInvitableNamespace extends AutoloadModule {
  AcceptanceToken?: typeof import("./acceptance-token.js").AcceptanceToken;
  Inviter?: typeof import("./inviter.js").Inviter;
  Invitation?: typeof import("./invitation.js").Invitation;
  InvitationDelivery?: typeof import("./invitation-delivery.js").InvitationDelivery;
  InvitationDeliveryJob?: typeof import("./invitation-delivery-job.js").InvitationDeliveryJob;
  Mailer?: typeof import("./mailer.js").Mailer;
  Mapping?: typeof import("./mapping.js").Mapping;
  ParameterSanitizer?: typeof import("./parameter-sanitizer.js").ParameterSanitizer;
  RegistrationsController?: typeof import("./app/controllers/devise-invitable/registrations-controller.js").RegistrationsController;
  Engine?: typeof import("./trails.js").Engine;
  Controllers: AutoloadModule & {
    Helpers?: typeof import("./controllers/helpers.js").Helpers;
  };
}

export const DeviseInvitable = {
  name: "DeviseInvitable",
  loadPath: {},
} as unknown as DeviseInvitableNamespace;
extend(DeviseInvitable, Autoload);
constSet(TopLevel, "DeviseInvitable", DeviseInvitable);

DeviseInvitable.Controllers = constSet(
  DeviseInvitable,
  "Controllers",
  extend({ name: "DeviseInvitable::Controllers", loadPath: {} }, Autoload),
);
