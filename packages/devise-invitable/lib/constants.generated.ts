import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./acceptance-token.js";
import * as m1 from "./controllers/helpers.js";
import * as m2 from "./devise-invitable.js";
import * as m3 from "./invitation-delivery.js";
import * as m4 from "./inviter.js";
import * as m5 from "./mailer.js";
import * as m6 from "./mapping.js";
import * as m7 from "./models.js";
import * as m8 from "./parameter-sanitizer.js";
import * as m9 from "./trails.js";

defineConstants([
  [() => m7, "Invitable", "Devise::Models::Invitable"],
  [() => m7, "ClassMethods", "Devise::Models::Invitable::ClassMethods"],
  [() => m0, "AcceptanceToken", "DeviseInvitable::AcceptanceToken"],
  [() => m2, "AmbiguousInviteKeyError", "DeviseInvitable::AmbiguousInviteKeyError"],
  [() => m1, "Helpers", "DeviseInvitable::Controllers::Helpers"],
  [() => m9, "Engine", "DeviseInvitable::Engine"],
  [() => m2, "InvitationDataTooLargeError", "DeviseInvitable::InvitationDataTooLargeError"],
  [() => m3, "InvitationDelivery", "DeviseInvitable::InvitationDelivery"],
  [() => m4, "Inviter", "DeviseInvitable::Inviter"],
  [() => m4, "ClassMethods", "DeviseInvitable::Inviter::ClassMethods"],
  [() => m5, "Mailer", "DeviseInvitable::Mailer"],
  [() => m6, "Mapping", "DeviseInvitable::Mapping"],
  [() => m2, "MissingInviteKeyError", "DeviseInvitable::MissingInviteKeyError"],
  [() => m8, "ParameterSanitizer", "DeviseInvitable::ParameterSanitizer"],
  [
    () => m2,
    "ResourceAttributesRequirePlaceholderError",
    "DeviseInvitable::ResourceAttributesRequirePlaceholderError",
  ],
]);
